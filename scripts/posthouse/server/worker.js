import { connect } from 'cloudflare:sockets';
const ALLOWED_MAIL_PORTS = new Set([143, 993, 465, 587]);
class SmtpError extends Error {
    stage;
    constructor(stage, message) {
        super(message);
        this.stage = stage;
        this.name = 'SmtpError';
    }
}
function assertAllowedMailPort(port, role) {
    const numPort = Number(port);
    if (!Number.isInteger(numPort) || numPort < 1 || numPort > 65535) {
        throw new Error(`${role} port is invalid`);
    }
    if (!ALLOWED_MAIL_PORTS.has(numPort)) {
        throw new Error(`${role} port ${numPort} is not allowed; only ${[...ALLOWED_MAIL_PORTS].join(', ')} are permitted`);
    }
    return numPort;
}
const jsonResponse = (data, status = 200) => {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Headers': '*',
            'Access-Control-Allow-Methods': '*',
        },
    });
};
const corsResponse = () => {
    return new Response(null, {
        status: 204,
        headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Headers': '*',
            'Access-Control-Allow-Methods': '*',
        },
    });
};
export default {
    async fetch(request, env) {
        if (request.method === 'OPTIONS') {
            return corsResponse();
        }
        const authHeader = request.headers.get('Authorization');
        const token = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null;
        if (!env.AUTH_TOKEN) {
            return jsonResponse({ ok: false, error: 'Worker AUTH_TOKEN secret is not set' }, 500);
        }
        if (token !== env.AUTH_TOKEN) {
            return jsonResponse({ ok: false, error: 'Unauthorized: Invalid Auth Token' }, 401);
        }
        const url = new URL(request.url);
        const path = url.pathname;
        try {
            const body = await request.json();
            const connInfo = body.connection;
            if (!connInfo || !connInfo.email || !connInfo.password) {
                return jsonResponse({ ok: false, error: 'Missing connection details or password' }, 400);
            }
            try {
                if (connInfo.imapPort != null && connInfo.imapPort !== '') {
                    connInfo.imapPort = assertAllowedMailPort(connInfo.imapPort, 'IMAP');
                }
                if (connInfo.smtpPort != null && connInfo.smtpPort !== '') {
                    connInfo.smtpPort = assertAllowedMailPort(connInfo.smtpPort, 'SMTP');
                }
            }
            catch (portError) {
                const message = portError instanceof Error ? portError.message : 'Invalid mail port';
                return jsonResponse({ ok: false, error: message, code: 'port_not_allowed' }, 400);
            }
            if (path === '/v1/test') {
                const result = await testConnection(connInfo);
                return jsonResponse({ ok: true, data: result });
            }
            if (path === '/v1/folders') {
                const folders = await getFolders(connInfo);
                return jsonResponse({ ok: true, data: folders });
            }
            if (path === '/v1/messages') {
                const folder = body.folder || 'INBOX';
                const page = body.page || 1;
                const pageSize = body.pageSize || 20;
                const unseenOnly = !!body.unseenOnly;
                const keyword = body.keyword || '';
                const result = await fetchMessages(connInfo, folder, page, pageSize, unseenOnly, keyword);
                return jsonResponse({ ok: true, data: result });
            }
            if (path === '/v1/message') {
                const folder = body.folder || 'INBOX';
                const uid = parseInt(body.uid);
                if (isNaN(uid)) {
                    return jsonResponse({ ok: false, error: 'Invalid UID' }, 400);
                }
                const message = await fetchMessageDetail(connInfo, folder, uid);
                return jsonResponse({ ok: true, data: message });
            }
            if (path === '/v1/send') {
                const mail = body.mail;
                if (!mail || !mail.to || !mail.subject) {
                    return jsonResponse({ ok: false, error: 'Missing mail headers (to, subject)' }, 400);
                }
                const result = await sendEmail(connInfo, mail);
                return jsonResponse({ ok: true, data: result });
            }
            if (path === '/v1/action') {
                const folder = body.folder || 'INBOX';
                const action = body.action;
                if (!action || !action.type || !action.uids) {
                    return jsonResponse({ ok: false, error: 'Invalid action parameters' }, 400);
                }
                const result = await applyMailAction(connInfo, folder, action);
                return jsonResponse({ ok: true, data: result });
            }
            return jsonResponse({ ok: false, error: 'Not Found' }, 404);
        }
        catch (error) {
            const errorName = error instanceof Error ? error.name : 'UnknownError';
            console.error('Worker request failed', { path, errorName });
            if (error instanceof SmtpError) {
                return jsonResponse({
                    ok: false,
                    error: `发送失败（${error.stage}）：${error.message}`,
                    code: `smtp_${error.stage}`,
                }, 502);
            }
            return jsonResponse({
                ok: false,
                error: '邮件中转服务内部错误，请稍后重试',
                code: 'internal_error',
            }, 500);
        }
    },
};
class SocketHelper {
    socket;
    writer;
    reader;
    decoder = new TextDecoder('utf-8');
    chunks = [];
    headOffset = 0;
    bufferedLength = 0;
    constructor(host, port, useTls, role = 'IMAP', useStartTls = false) {
        const numPort = assertAllowedMailPort(port, role);
        const isTls = String(useTls) === 'true' || numPort === 993 || numPort === 465;
        const canStartTls = !isTls && (String(useStartTls) === 'true' || numPort === 587);
        const secureTransport = isTls ? 'on' : canStartTls ? 'starttls' : 'off';
        console.log(`Socket connecting to ${host}:${numPort} (TLS: ${isTls}, StartTLS: ${canStartTls})`);
        this.socket = connect({ hostname: String(host).trim(), port: numPort }, { secureTransport, allowHalfOpen: false });
        this.writer = this.socket.writable.getWriter();
        this.reader = this.socket.readable.getReader();
    }
    async write(data) {
        const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
        await this.writer.write(bytes);
    }
    findByte(target) {
        let scanned = 0;
        for (let i = 0; i < this.chunks.length; i++) {
            const chunk = this.chunks[i];
            const start = i === 0 ? this.headOffset : 0;
            const idx = chunk.indexOf(target, start);
            if (idx >= 0) {
                return scanned + (idx - start);
            }
            scanned += chunk.length - start;
        }
        return -1;
    }
    consumeBytes(count) {
        if (count <= 0)
            return new Uint8Array(0);
        const out = new Uint8Array(count);
        let written = 0;
        while (written < count && this.chunks.length > 0) {
            const head = this.chunks[0];
            const available = head.length - this.headOffset;
            const take = Math.min(count - written, available);
            out.set(head.subarray(this.headOffset, this.headOffset + take), written);
            written += take;
            this.bufferedLength -= take;
            if (this.headOffset + take >= head.length) {
                this.chunks.shift();
                this.headOffset = 0;
            }
            else {
                this.headOffset += take;
            }
        }
        return out;
    }
    async readMore() {
        const { value, done } = await this.reader.read();
        if (done || !value || value.length === 0) {
            return false;
        }
        this.chunks.push(value);
        this.bufferedLength += value.length;
        return true;
    }
    async readLineBytes() {
        while (this.findByte(0x0a) < 0) {
            const hasMore = await this.readMore();
            if (!hasMore) {
                if (this.bufferedLength > 0) {
                    return this.consumeBytes(this.bufferedLength);
                }
                throw new Error('Socket closed prematurely');
            }
        }
        const lfDistance = this.findByte(0x0a);
        return this.consumeBytes(lfDistance + 1);
    }
    async readExactBytes(count) {
        if (count <= 0)
            return new Uint8Array(0);
        while (this.bufferedLength < count) {
            const hasMore = await this.readMore();
            if (!hasMore) {
                throw new Error('Socket closed prematurely while reading literal');
            }
        }
        return this.consumeBytes(count);
    }
    async readLine() {
        const lineBytes = await this.readLineBytes();
        return this.decoder.decode(lineBytes);
    }
    startTls() {
        this.writer.releaseLock();
        this.reader.releaseLock();
        const secureSocket = this.socket.startTls();
        this.socket = secureSocket;
        this.writer = secureSocket.writable.getWriter();
        this.reader = secureSocket.readable.getReader();
        this.chunks = [];
        this.headOffset = 0;
        this.bufferedLength = 0;
    }
    async close() {
        try {
            this.writer.releaseLock();
            this.reader.releaseLock();
            await this.socket.close();
        }
        catch { }
    }
    async readImapResponseWithLiterals(tag) {
        const lines = [];
        const bodyLiterals = [];
        while (true) {
            let line = await this.readLine();
            while (true) {
                const litMatch = line.match(/(BODY(?:\[[^\]]*\])?\s*)?\{(\d+)\}\r?\n$/i);
                if (!litMatch)
                    break;
                const isBodyLiteral = Boolean(litMatch[1]);
                const byteCount = parseInt(litMatch[2], 10);
                const literalBytes = await this.readExactBytes(byteCount);
                const continuation = await this.readLine();
                if (isBodyLiteral) {
                    bodyLiterals.push(literalBytes);
                    line = line.replace(/\{(\d+)\}\r?\n$/, '""') + continuation;
                }
                else {
                    const decodedLit = this.decoder.decode(literalBytes).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
                    line = line.replace(/\{(\d+)\}\r?\n$/, `"${decodedLit}"`) + continuation;
                }
            }
            lines.push(line);
            if (line.startsWith(tag + ' ')) {
                break;
            }
        }
        return { lines, bodyLiterals };
    }
    async readImapResponse(tag) {
        const { lines } = await this.readImapResponseWithLiterals(tag);
        return lines;
    }
    async readSmtpResponse() {
        let result = '';
        while (true) {
            const line = await this.readLine();
            result += line;
            if (line.length >= 4 && line[3] === ' ') {
                break;
            }
        }
        return result;
    }
}
async function executeImap(conn, fn) {
    const helper = new SocketHelper(conn.imapHost, conn.imapPort, conn.imapSecure, 'IMAP');
    try {
        const banner = await helper.readLine();
        if (!banner.includes('OK')) {
            throw new Error('IMAP connection banner failed: ' + banner);
        }
        const loginTag = 'A1';
        const safeUser = escapeString(conn.username || conn.email);
        const safePass = escapeString(conn.password);
        await helper.write(`${loginTag} LOGIN "${safeUser}" "${safePass}"\r\n`);
        const loginResp = await helper.readImapResponse(loginTag);
        const lastLine = loginResp[loginResp.length - 1];
        if (!lastLine.includes(' OK')) {
            throw new Error('IMAP Login failed: ' + lastLine);
        }
        try {
            const idTag = 'A_ID';
            await helper.write(`${idTag} ID ("name" "iPhone" "version" "14.4" "vendor" "apple")\r\n`);
            await helper.readImapResponse(idTag);
        }
        catch (e) {
            console.log('IMAP ID command failed or not supported:', e.message);
        }
        return await fn(helper);
    }
    finally {
        try {
            await helper.write('A999 LOGOUT\r\n');
        }
        catch { }
        await helper.close();
    }
}
function escapeString(val) {
    return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}
async function testConnection(conn) {
    return executeImap(conn, async (helper) => {
        const tag = 'A2';
        await helper.write(`${tag} SELECT "INBOX"\r\n`);
        const resp = await helper.readImapResponse(tag);
        const lastLine = resp[resp.length - 1];
        if (!lastLine.includes(' OK')) {
            throw new Error('Select INBOX failed: ' + lastLine);
        }
        let exists = 0;
        for (const line of resp) {
            const match = line.match(/\*\s+(\d+)\s+EXISTS/i);
            if (match) {
                exists = parseInt(match[1]);
            }
        }
        return { folder: 'INBOX', exists };
    });
}
async function getFolders(conn) {
    return executeImap(conn, async (helper) => {
        const tag = 'A2';
        await helper.write(`${tag} LIST "" "*"\r\n`);
        const resp = await helper.readImapResponse(tag);
        const folders = [];
        for (const line of resp) {
            const match = line.match(/\*\s+LIST\s+\((.*?)\)\s+"(.*?)"\s+"(.*?)"/i);
            if (match) {
                folders.push({
                    flags: match[1].split(' ').map(f => f.trim()),
                    delimiter: match[2],
                    name: unescapeImapFolderName(match[3]),
                });
            }
            else {
                const simpleMatch = line.match(/\*\s+LIST\s+\((.*?)\)\s+([^\s]+)\s+([^\s]+)/i);
                if (simpleMatch) {
                    folders.push({
                        flags: simpleMatch[1].split(' ').map(f => f.trim()),
                        delimiter: simpleMatch[2],
                        name: unescapeImapFolderName(simpleMatch[3]),
                    });
                }
            }
        }
        return folders;
    });
}
function unescapeImapFolderName(name) {
    if (name.startsWith('"') && name.endsWith('"')) {
        name = name.slice(1, -1);
    }
    return name.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
}
async function fetchMessages(conn, folder, page, pageSize, unseenOnly, keyword) {
    return executeImap(conn, async (helper) => {
        const selectTag = 'A2';
        await helper.write(`${selectTag} SELECT "${escapeString(folder)}"\r\n`);
        const selectResp = await helper.readImapResponse(selectTag);
        const lastSelect = selectResp[selectResp.length - 1];
        if (!lastSelect.includes(' OK')) {
            throw new Error(`Select folder ${folder} failed: ${lastSelect}`);
        }
        let exists = 0;
        for (const line of selectResp) {
            const match = line.match(/\*\s+(\d+)\s+EXISTS/i);
            if (match)
                exists = parseInt(match[1]);
        }
        if (exists === 0) {
            return { folder, total: 0, page, pageSize, messages: [] };
        }
        let sequenceRange = '';
        let totalCount = exists;
        const useSearch = unseenOnly || !!keyword;
        if (useSearch) {
            const searchTag = 'A3';
            let searchCmd = `${searchTag} SEARCH`;
            if (unseenOnly) {
                searchCmd += ' UNSEEN';
            }
            if (keyword) {
                searchCmd += ` TEXT "${escapeString(keyword)}"`;
            }
            searchCmd += '\r\n';
            await helper.write(searchCmd);
            const searchResp = await helper.readImapResponse(searchTag);
            let seqs = [];
            for (const line of searchResp) {
                if (line.startsWith('* SEARCH')) {
                    const parts = line.substring(9).trim().split(' ');
                    for (const p of parts) {
                        const num = parseInt(p);
                        if (!isNaN(num))
                            seqs.push(num);
                    }
                }
            }
            if (seqs.length === 0) {
                return { folder, total: 0, page, pageSize, messages: [] };
            }
            totalCount = seqs.length;
            seqs.sort((a, b) => b - a);
            const startIdx = (page - 1) * pageSize;
            const paginatedSeqs = seqs.slice(startIdx, startIdx + pageSize);
            if (paginatedSeqs.length === 0) {
                return { folder, total: totalCount, page, pageSize, messages: [] };
            }
            sequenceRange = paginatedSeqs.join(',');
        }
        else {
            const end = exists - ((page - 1) * pageSize);
            if (end < 1) {
                return { folder, total: exists, page, pageSize, messages: [] };
            }
            const start = Math.max(1, exists - (page * pageSize) + 1);
            if (start > end) {
                return { folder, total: exists, page, pageSize, messages: [] };
            }
            sequenceRange = `${start}:${end}`;
        }
        const fetchTag = 'A4';
        await helper.write(`${fetchTag} FETCH ${sequenceRange} (UID FLAGS INTERNALDATE RFC822.SIZE ENVELOPE)\r\n`);
        const fetchResp = await helper.readImapResponse(fetchTag);
        const messages = parseImapFetchEnvelope(fetchResp);
        messages.sort((a, b) => b.uid - a.uid);
        return {
            folder,
            total: totalCount,
            page,
            pageSize,
            messages
        };
    });
}
async function fetchMessageDetail(conn, folder, uid) {
    return executeImap(conn, async (helper) => {
        const selectTag = 'A2';
        await helper.write(`${selectTag} SELECT "${escapeString(folder)}"\r\n`);
        const selectResp = await helper.readImapResponse(selectTag);
        if (!selectResp[selectResp.length - 1].includes(' OK')) {
            throw new Error(`Select folder ${folder} failed`);
        }
        const fetchTag = 'A3';
        await helper.write(`${fetchTag} UID FETCH ${uid} (BODY.PEEK[] FLAGS INTERNALDATE RFC822.SIZE ENVELOPE)\r\n`);
        const { lines: fetchResp, bodyLiterals } = await helper.readImapResponseWithLiterals(fetchTag);
        const rawMimeBytes = bodyLiterals[0];
        const rawMime = rawMimeBytes
            ? decodeRawBytesToString(rawMimeBytes)
            : parseImapFetchBody(fetchResp);
        const envelopeList = parseImapFetchEnvelope(fetchResp);
        const envelope = envelopeList[0] || {};
        const parsed = parseMime(rawMime, rawMimeBytes);
        return {
            uid,
            seq: envelope.seq || 0,
            subject: parsed.subject || envelope.subject || '(无主题)',
            from: parsed.from?.length ? parsed.from : envelope.from || [],
            to: parsed.to?.length ? parsed.to : envelope.to || [],
            cc: parsed.cc || [],
            bcc: parsed.bcc || [],
            replyTo: parsed.replyTo?.length ? parsed.replyTo : envelope.replyTo || [],
            date: parsed.date || envelope.date || envelope.envelopeDate || new Date().toISOString(),
            seen: envelope.seen ?? true,
            flagged: envelope.flagged ?? false,
            hasAttachment: parsed.hasAttachment || false,
            snippet: parsed.text ? parsed.text.substring(0, 100) : '',
            size: envelope.size || (rawMimeBytes ? rawMimeBytes.length : rawMime.length),
            text: parsed.text || '',
            html: parsed.html || '',
            messageId: parsed.messageId || envelope.messageId || '',
            inReplyTo: parsed.inReplyTo || envelope.inReplyTo || '',
            references: parsed.references || '',
            attachments: parsed.attachments || [],
        };
    });
}
async function resolveTrashFolder(helper) {
    const tag = 'A2SU';
    await helper.write(`${tag} LIST "" "*"\r\n`);
    const resp = await helper.readImapResponse(tag);
    const folders = [];
    for (const line of resp) {
        const match = line.match(/\*\s+(?:LIST|XLIST)\s+\((.*?)\)\s+(?:"[^"]*"|\S+)\s+(?:"((?:[^"\\]|\\.)*)"|(\S+))/i);
        if (!match)
            continue;
        const rawName = match[2] != null ? match[2] : match[3];
        folders.push({
            flags: match[1].split(/\s+/).map(f => f.trim()).filter(Boolean),
            name: unescapeImapFolderName(rawName),
        });
    }
    const byFlag = folders.find(f => f.flags.some(flag => flag.toLowerCase() === '\\trash'));
    if (byFlag)
        return byFlag.name;
    const byName = folders.find(f => /^(?:deleted messages|trash|deleted|&XfJT0ZAB-|\[gmail\]\/trash|已删除)$/i.test(f.name));
    return byName ? byName.name : null;
}
async function moveUidsToFolder(helper, uidsStr, targetFolder) {
    const escaped = escapeString(targetFolder);
    const moveTag = 'A3MV';
    await helper.write(`${moveTag} UID MOVE ${uidsStr} "${escaped}"\r\n`);
    const moveResp = await helper.readImapResponse(moveTag);
    const moveLast = moveResp[moveResp.length - 1] || '';
    if (moveLast.includes(' OK')) {
        return true;
    }
    const copyTag = 'A3CP';
    await helper.write(`${copyTag} UID COPY ${uidsStr} "${escaped}"\r\n`);
    const copyResp = await helper.readImapResponse(copyTag);
    const copyLast = copyResp[copyResp.length - 1] || '';
    if (!copyLast.includes(' OK')) {
        return false;
    }
    const storeTag = 'A3ST';
    await helper.write(`${storeTag} UID STORE ${uidsStr} +FLAGS (\\Deleted)\r\n`);
    const storeResp = await helper.readImapResponse(storeTag);
    const storeLast = storeResp[storeResp.length - 1] || '';
    if (!storeLast.includes(' OK')) {
        return false;
    }
    const expungeTag = 'A3EX';
    await helper.write(`${expungeTag} UID EXPUNGE ${uidsStr}\r\n`);
    const expungeResp = await helper.readImapResponse(expungeTag);
    const expungeLast = expungeResp[expungeResp.length - 1] || '';
    if (!expungeLast.includes(' OK')) {
        const fallbackTag = 'A3EXF';
        await helper.write(`${fallbackTag} EXPUNGE\r\n`);
        await helper.readImapResponse(fallbackTag);
    }
    return true;
}
async function applyMailAction(conn, folder, action) {
    return executeImap(conn, async (helper) => {
        const selectTag = 'A2';
        await helper.write(`${selectTag} SELECT "${escapeString(folder)}"\r\n`);
        const selectResp = await helper.readImapResponse(selectTag);
        if (!selectResp[selectResp.length - 1].includes(' OK')) {
            throw new Error(`Select folder ${folder} failed`);
        }
        const tag = 'A3';
        const uidsStr = action.uids.join(',');
        if (action.type === 'markSeen') {
            const op = action.seen ? '+FLAGS' : '-FLAGS';
            await helper.write(`${tag} UID STORE ${uidsStr} ${op} (\\Seen)\r\n`);
        }
        else if (action.type === 'flag') {
            const op = action.flagged ? '+FLAGS' : '-FLAGS';
            await helper.write(`${tag} UID STORE ${uidsStr} ${op} (\\Flagged)\r\n`);
        }
        else if (action.type === 'delete') {
            const trashFolder = await resolveTrashFolder(helper);
            const isGmail = String(conn.imapHost).toLowerCase().includes('gmail') ||
                String(conn.imapHost).toLowerCase().includes('imap.google');
            const isTrashFolder = (trashFolder && trashFolder.toLowerCase() === folder.toLowerCase()) ||
                /trash|deleted|已删除|&xfjt0zab-/i.test(folder);
            if (!isTrashFolder) {
                const candidates = trashFolder
                    ? (isGmail && trashFolder !== '[Gmail]/Trash' ? [trashFolder, '[Gmail]/Trash'] : [trashFolder])
                    : (isGmail ? ['[Gmail]/Trash'] : []);
                for (let i = 0; i < candidates.length; i++) {
                    const moved = await moveUidsToFolder(helper, uidsStr, candidates[i]);
                    if (moved) {
                        return { updated: action.uids.length };
                    }
                }
            }
            await helper.write(`${tag} UID STORE ${uidsStr} +FLAGS (\\Deleted)\r\n`);
            const storeResp = await helper.readImapResponse(tag);
            const storeLast = storeResp[storeResp.length - 1];
            if (!storeLast.includes(' OK')) {
                throw new Error('Failed to mark messages as deleted: ' + storeLast);
            }
            const expungeTag = 'A4';
            await helper.write(`${expungeTag} UID EXPUNGE ${uidsStr}\r\n`);
            const expungeResp = await helper.readImapResponse(expungeTag);
            const expungeLast = expungeResp[expungeResp.length - 1];
            if (!expungeLast.includes(' OK')) {
                const fallbackTag = 'A5';
                await helper.write(`${fallbackTag} EXPUNGE\r\n`);
                await helper.readImapResponse(fallbackTag);
            }
            return { updated: action.uids.length };
        }
        else if (action.type === 'move') {
            const moved = await moveUidsToFolder(helper, uidsStr, action.folder);
            if (!moved) {
                throw new Error(`Failed to move messages to ${action.folder}`);
            }
            return { updated: action.uids.length };
        }
        else {
            throw new Error('Unsupported action type: ' + action.type);
        }
        const actionResp = await helper.readImapResponse(tag);
        const lastLine = actionResp[actionResp.length - 1];
        if (!lastLine.includes(' OK')) {
            throw new Error('Mail action failed: ' + lastLine);
        }
        return { updated: action.uids.length };
    });
}
async function sendEmail(conn, mail) {
    const useTls = conn.smtpSecure;
    const helper = new SocketHelper(conn.smtpHost, conn.smtpPort, useTls, 'SMTP', conn.smtpStartTLS);
    try {
        let resp = await helper.readSmtpResponse();
        if (!resp.startsWith('220')) {
            throw new SmtpError('greeting', resp.trim());
        }
        await helper.write(`EHLO ${conn.smtpHost}\r\n`);
        resp = await helper.readSmtpResponse();
        if (!resp.startsWith('250')) {
            throw new SmtpError('ehlo', resp.trim());
        }
        if (conn.smtpStartTLS) {
            await helper.write('STARTTLS\r\n');
            resp = await helper.readSmtpResponse();
            if (!resp.startsWith('220')) {
                throw new SmtpError('starttls', resp.trim());
            }
            await helper.startTls();
            await helper.write(`EHLO ${conn.smtpHost}\r\n`);
            resp = await helper.readSmtpResponse();
            if (!resp.startsWith('250')) {
                throw new SmtpError('ehlo_tls', resp.trim());
            }
        }
        await helper.write('AUTH LOGIN\r\n');
        resp = await helper.readSmtpResponse();
        if (!resp.startsWith('334')) {
            throw new SmtpError('auth_init', resp.trim());
        }
        const userB64 = btoa(conn.username || conn.email);
        await helper.write(`${userB64}\r\n`);
        resp = await helper.readSmtpResponse();
        if (!resp.startsWith('334')) {
            throw new SmtpError('auth_user', resp.trim());
        }
        const passB64 = btoa(conn.password);
        await helper.write(`${passB64}\r\n`);
        resp = await helper.readSmtpResponse();
        if (!resp.startsWith('235')) {
            throw new SmtpError('auth_password', resp.trim());
        }
        await helper.write(`MAIL FROM:<${conn.email}>\r\n`);
        resp = await helper.readSmtpResponse();
        if (!resp.startsWith('250')) {
            throw new SmtpError('mail_from', resp.trim());
        }
        const allRecipients = [
            ...(mail.to || []),
            ...(mail.cc || []),
            ...(mail.bcc || []),
        ];
        for (const to of allRecipients) {
            const emailOnly = extractEmailAddress(to);
            await helper.write(`RCPT TO:<${emailOnly}>\r\n`);
            resp = await helper.readSmtpResponse();
            if (!resp.startsWith('250')) {
                throw new SmtpError('rcpt_to', `${emailOnly} 被拒绝：${resp.trim()}`);
            }
        }
        await helper.write('DATA\r\n');
        resp = await helper.readSmtpResponse();
        if (!resp.startsWith('354')) {
            throw new SmtpError('data_init', resp.trim());
        }
        const messageId = `<${Date.now()}.${Math.random().toString(36).slice(2)}@cloudflare-worker-mail>`;
        let mime = '';
        mime += `Message-ID: ${messageId}\r\n`;
        mime += `From: ${mail.fromName ? `${encodeMailHeader(mail.fromName)} ` : ''}<${conn.email}>\r\n`;
        mime += `To: ${mail.to.join(', ')}\r\n`;
        if (mail.cc?.length)
            mime += `Cc: ${mail.cc.join(', ')}\r\n`;
        if (mail.replyTo)
            mime += `Reply-To: ${mail.replyTo}\r\n`;
        mime += `Subject: ${encodeMailHeader(mail.subject)}\r\n`;
        mime += `Date: ${new Date().toUTCString()}\r\n`;
        mime += `MIME-Version: 1.0\r\n`;
        if (mail.inReplyTo)
            mime += `In-Reply-To: ${mail.inReplyTo}\r\n`;
        if (mail.references)
            mime += `References: ${mail.references}\r\n`;
        const hasAttachments = mail.attachments && mail.attachments.length > 0;
        const mixedBoundary = hasAttachments ? '----=_Mixed_Part_' + Math.random().toString(36).slice(2, 10) : '';
        if (hasAttachments) {
            mime += `Content-Type: multipart/mixed; boundary="${mixedBoundary}"\r\n\r\n`;
            mime += `--${mixedBoundary}\r\n`;
        }
        if (mail.text && mail.html) {
            const boundary = '----=_Part_' + Math.random().toString(36).slice(2, 10);
            mime += `Content-Type: multipart/alternative; boundary="${boundary}"\r\n\r\n`;
            mime += `--${boundary}\r\n`;
            mime += `Content-Type: text/plain; charset=UTF-8\r\n`;
            mime += `Content-Transfer-Encoding: base64\r\n\r\n`;
            mime += utf8ToBase64(mail.text.replace(/\r?\n/g, '\r\n')).match(/.{1,76}/g)?.join('\r\n') + '\r\n\r\n';
            mime += `--${boundary}\r\n`;
            mime += `Content-Type: text/html; charset=UTF-8\r\n`;
            mime += `Content-Transfer-Encoding: base64\r\n\r\n`;
            mime += utf8ToBase64(mail.html.replace(/\r?\n/g, '\r\n')).match(/.{1,76}/g)?.join('\r\n') + '\r\n\r\n';
            mime += `--${boundary}--`;
        }
        else if (mail.html) {
            mime += `Content-Type: text/html; charset=UTF-8\r\n`;
            mime += `Content-Transfer-Encoding: base64\r\n\r\n`;
            mime += utf8ToBase64(mail.html.replace(/\r?\n/g, '\r\n')).match(/.{1,76}/g)?.join('\r\n');
        }
        else {
            mime += `Content-Type: text/plain; charset=UTF-8\r\n`;
            mime += `Content-Transfer-Encoding: base64\r\n\r\n`;
            mime += utf8ToBase64((mail.text || '').replace(/\r?\n/g, '\r\n')).match(/.{1,76}/g)?.join('\r\n');
        }
        if (hasAttachments) {
            mime += '\r\n';
            for (const att of mail.attachments) {
                const attMimeType = att.mimeType || 'application/octet-stream';
                mime += `--${mixedBoundary}\r\n`;
                mime += `Content-Type: ${attMimeType}; name="${encodeMailHeader(att.filename)}"\r\n`;
                mime += `Content-Disposition: attachment; filename="${encodeMailHeader(att.filename)}"\r\n`;
                mime += `Content-Transfer-Encoding: base64\r\n\r\n`;
                let cleanBase64 = att.content;
                if (cleanBase64.includes(';base64,')) {
                    cleanBase64 = cleanBase64.split(';base64,')[1];
                }
                mime += cleanBase64.replace(/\s/g, '').match(/.{1,76}/g)?.join('\r\n') + '\r\n';
            }
            mime += `--${mixedBoundary}--`;
        }
        const safeContent = mime.replace(/\r?\n\./g, '\r\n..');
        const payload = new TextEncoder().encode(safeContent);
        const CHUNK = 32 * 1024;
        for (let i = 0; i < payload.length; i += CHUNK) {
            await helper.write(payload.subarray(i, i + CHUNK));
        }
        await helper.write('\r\n.\r\n');
        resp = await helper.readSmtpResponse();
        if (!resp.startsWith('250')) {
            throw new SmtpError('data_body', resp.trim());
        }
        try {
            await helper.write('QUIT\r\n');
            await helper.readSmtpResponse();
        }
        catch { }
        return { messageId };
    }
    finally {
        await helper.close();
    }
}
function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    const chunkSize = 8192;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode.apply(null, Array.from(bytes.slice(i, i + chunkSize)));
    }
    return btoa(binary);
}
function extractEmailAddress(addressStr) {
    const match = addressStr.match(/<([^>]+)>/);
    return match ? match[1].trim() : addressStr.trim();
}
function encodeMailHeader(text) {
    if (/^[ -~]*$/.test(text))
        return text;
    const b64 = utf8ToBase64(text);
    return `=?UTF-8?B?${b64}?=`;
}
function extractEnvelope(rest) {
    const envIdx = rest.indexOf('ENVELOPE');
    if (envIdx === -1)
        return null;
    let startIdx = envIdx + 8;
    while (startIdx < rest.length && rest[startIdx] !== '(') {
        startIdx++;
    }
    if (startIdx >= rest.length)
        return null;
    return rest.substring(startIdx + 1);
}
function parseImapFetchEnvelope(lines) {
    const fullText = lines.join('\n');
    const list = [];
    const blocks = fullText.split(/\n(?=\*\s+\d+\s+FETCH\s+\(|\w+\s+OK)/);
    for (const block of blocks) {
        const match = block.match(/^\*\s+(\d+)\s+FETCH\s+\(([\s\S]*)/i);
        if (!match)
            continue;
        const seq = parseInt(match[1]);
        const rest = match[2];
        const currentObj = {
            seq,
            seen: false,
            flagged: false,
            hasAttachment: false,
            snippet: '',
            size: 0,
            subject: '(无主题)',
            from: [],
            to: [],
            date: '',
        };
        const uidMatch = rest.match(/UID\s+(\d+)/i);
        if (uidMatch)
            currentObj.uid = parseInt(uidMatch[1]);
        const sizeMatch = rest.match(/RFC822\.SIZE\s+(\d+)/i);
        if (sizeMatch)
            currentObj.size = parseInt(sizeMatch[1]);
        const flagsMatch = rest.match(/FLAGS\s+\((.*?)\)/i);
        if (flagsMatch) {
            const flagsStr = flagsMatch[1].toLowerCase();
            currentObj.seen = flagsStr.includes('\\seen');
            currentObj.flagged = flagsStr.includes('\\flagged');
        }
        const dateMatch = rest.match(/INTERNALDATE\s+"([^"]+)"/i);
        if (dateMatch)
            currentObj.date = dateMatch[1];
        const envContent = extractEnvelope(rest);
        if (envContent) {
            parseEnvelopeString(envContent, currentObj);
            if (!currentObj.date && currentObj.envelopeDate) {
                currentObj.date = currentObj.envelopeDate;
            }
        }
        list.push(currentObj);
    }
    console.log("IMAP FETCH parsed messages count:", list.length);
    if (list.length === 0 && fullText.length > 0) {
        console.log("Failed to parse any messages. Raw IMAP Text length:", fullText.length);
        console.log("Raw IMAP Text preview:", fullText.substring(0, 500));
    }
    return list;
}
function parseEnvelopeString(envStr, targetObj) {
    const parts = parseParentheses(envStr);
    if (parts.length >= 10) {
        targetObj.envelopeDate = cleanEnvValue(parts[0]);
        targetObj.subject = decodeImapHeader(cleanEnvValue(parts[1]));
        targetObj.from = parseAddressesGroup(parts[2]);
        targetObj.sender = parseAddressesGroup(parts[3]);
        targetObj.replyTo = parseAddressesGroup(parts[4]);
        targetObj.to = parseAddressesGroup(parts[5]);
        targetObj.cc = parseAddressesGroup(parts[6]);
        targetObj.bcc = parseAddressesGroup(parts[7]);
        targetObj.inReplyTo = cleanEnvValue(parts[8]);
        targetObj.messageId = cleanEnvValue(parts[9]);
    }
}
function cleanEnvValue(val) {
    if (!val || val.toUpperCase() === 'NIL')
        return '';
    if (val.startsWith('"') && val.endsWith('"')) {
        return val.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }
    return val;
}
function parseAddressesGroup(val) {
    if (!val || val.toUpperCase() === 'NIL')
        return [];
    let inner = val.trim();
    if (inner.startsWith('(') && inner.endsWith(')')) {
        inner = inner.slice(1, -1);
    }
    const items = parseParentheses(inner);
    const addresses = [];
    for (const item of items) {
        const elements = parseParentheses(item.slice(1, -1));
        if (elements.length >= 4) {
            const name = cleanEnvValue(elements[0]);
            const user = cleanEnvValue(elements[2]);
            const host = cleanEnvValue(elements[3]);
            addresses.push({
                name: name ? decodeImapHeader(name) : undefined,
                address: `${user}@${host}`,
            });
        }
    }
    return addresses;
}
function parseParentheses(str) {
    const result = [];
    let depth = 0;
    let inQuote = false;
    let current = '';
    for (let i = 0; i < str.length; i++) {
        const char = str[i];
        if (char === '"' && str[i - 1] !== '\\') {
            inQuote = !inQuote;
            current += char;
        }
        else if (inQuote) {
            current += char;
        }
        else if (char === '(') {
            depth++;
            current += char;
        }
        else if (char === ')') {
            depth--;
            current += char;
            if (depth === 0) {
                result.push(current.trim());
                current = '';
            }
        }
        else if (depth > 0) {
            current += char;
        }
        else {
            if (char === ' ') {
                if (current.trim()) {
                    result.push(current.trim());
                    current = '';
                }
            }
            else {
                current += char;
            }
        }
    }
    if (current.trim()) {
        result.push(current.trim());
    }
    return result;
}
function bytesToLatin1(bytes) {
    let out = '';
    const chunk = 8192;
    for (let i = 0; i < bytes.length; i += chunk) {
        out += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
    }
    return out;
}
function latin1ToBytes(str) {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
        out[i] = str.charCodeAt(i) & 0xff;
    }
    return out;
}
function decodeBytesWithCharset(bytes, rawCharset) {
    const charset = (rawCharset || 'utf-8').trim().replace(/^["']|["']$/g, '').toLowerCase();
    const normalized = charset === 'gb2312' ? 'gb18030' : charset;
    try {
        return new TextDecoder(normalized).decode(bytes);
    }
    catch {
        return new TextDecoder('utf-8').decode(bytes);
    }
}
function decodeRawBytesToString(bytes) {
    return bytesToLatin1(bytes);
}
function parseImapFetchBody(lines) {
    let raw = '';
    let collecting = false;
    let byteCount = 0;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!collecting) {
            const match = line.match(/BODY\[.*\]\s+\{(\d+)\}/i);
            if (match) {
                byteCount = parseInt(match[1]);
                collecting = true;
            }
        }
        else {
            raw += line;
            if (raw.length >= byteCount) {
                raw = raw.substring(0, byteCount);
                break;
            }
        }
    }
    return raw;
}
function decodeImapHeader(val) {
    if (!val)
        return '';
    const collapsed = val.replace(/\?=\s+=\?/g, '?==?');
    const regex = /=\?([^?]+)\?([QB])\?([^?]*)\?=/gi;
    return collapsed.replace(regex, (match, charset, encoding, text) => {
        if (encoding.toUpperCase() === 'B') {
            try {
                const bin = atob(text.replace(/\s+/g, ''));
                const bytes = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) {
                    bytes[i] = bin.charCodeAt(i);
                }
                return decodeBytesWithCharset(bytes, charset);
            }
            catch {
                return text;
            }
        }
        else if (encoding.toUpperCase() === 'Q') {
            let qp = text.replace(/_/g, ' ');
            qp = qp.replace(/=([0-9A-F]{2})/gi, (m, hex) => {
                return String.fromCharCode(parseInt(hex, 16));
            });
            try {
                const bytes = new Uint8Array(qp.length);
                for (let i = 0; i < qp.length; i++) {
                    bytes[i] = qp.charCodeAt(i);
                }
                return decodeBytesWithCharset(bytes, charset);
            }
            catch {
                return qp;
            }
        }
        return match;
    });
}
function parseMime(raw) {
    const result = {
        subject: '',
        from: [],
        to: [],
        cc: [],
        bcc: [],
        replyTo: [],
        date: '',
        text: '',
        html: '',
        messageId: '',
        inReplyTo: '',
        references: '',
        hasAttachment: false,
        attachments: [],
    };
    const splitIdx = raw.search(/\r?\n\r?\n/);
    if (splitIdx < 0)
        return result;
    const headerPart = raw.substring(0, splitIdx);
    const bodyPart = raw.substring(splitIdx).replace(/^\r?\n\r?\n/, '');
    const headers = parseHeaders(headerPart);
    result.subject = decodeImapHeader(headers['subject'] || '');
    result.messageId = headers['message-id'] || '';
    result.inReplyTo = headers['in-reply-to'] || '';
    result.references = headers['references'] || '';
    result.date = headers['date'] || '';
    if (headers['from'])
        result.from = parseRawAddressHeader(headers['from']);
    if (headers['to'])
        result.to = parseRawAddressHeader(headers['to']);
    if (headers['cc'])
        result.cc = parseRawAddressHeader(headers['cc']);
    if (headers['bcc'])
        result.bcc = parseRawAddressHeader(headers['bcc']);
    if (headers['reply-to'])
        result.replyTo = parseRawAddressHeader(headers['reply-to']);
    const contentType = headers['content-type'] || '';
    const transferEncoding = headers['content-transfer-encoding'] || '';
    const topDisposition = headers['content-disposition'] || '';
    const topContentId = headers['content-id'] || '';
    parseBodyPart(bodyPart, contentType, transferEncoding, result, topDisposition, topContentId);
    return result;
}
function parseHeaders(rawHeaders) {
    const map = {};
    const lines = rawHeaders.split(/\r?\n/);
    let currentKey = '';
    for (const line of lines) {
        if (line.startsWith(' ') || line.startsWith('\t')) {
            if (currentKey) {
                map[currentKey] += ' ' + line.trim();
            }
        }
        else {
            const colonIdx = line.indexOf(':');
            if (colonIdx > 0) {
                currentKey = line.substring(0, colonIdx).toLowerCase().trim();
                map[currentKey] = line.substring(colonIdx + 1).trim();
            }
        }
    }
    return map;
}
function parseRawAddressHeader(val) {
    const addresses = [];
    const parts = val.split(',');
    for (let part of parts) {
        part = part.trim();
        if (!part)
            continue;
        const match = part.match(/(.*?)<([^>]+)>/);
        if (match) {
            let name = match[1].trim();
            if (name.startsWith('"') && name.endsWith('"')) {
                name = name.slice(1, -1);
            }
            addresses.push({
                name: decodeImapHeader(name) || undefined,
                address: match[2].trim(),
            });
        }
        else {
            addresses.push({
                address: part,
            });
        }
    }
    return addresses;
}
function collectAttachmentPart(rawBody, contentType, transferEncoding, disposition, rawContentId, result) {
    const dispositionLower = (disposition || '').toLowerCase();
    const mimeType = (contentType || '').split(';')[0].trim().toLowerCase();
    const contentId = (rawContentId || '').trim().replace(/^<|>$/g, '').trim();
    let filename = '';
    const dispMatch = (disposition || '').match(/filename\*?=(?:UTF-8''|"?)([^\";\r\n]+)"?/i);
    if (dispMatch) {
        const rawName = dispMatch[1].replace(/"/g, '');
        try {
            filename = decodeURIComponent(rawName);
        }
        catch {
            filename = rawName;
        }
    }
    else {
        const typeMatch = (contentType || '').match(/name="?([^\";\r\n]+)"?/i);
        if (typeMatch) {
            filename = typeMatch[1];
        }
    }
    const isNamedAttachment = dispositionLower.includes('attachment') || !!filename;
    const isInlineImage = mimeType.startsWith('image/') &&
        (dispositionLower.includes('inline') || !!contentId);
    const shouldCollect = isNamedAttachment || isInlineImage || !!contentId;
    if (!shouldCollect)
        return false;
    if (!result.attachments)
        result.attachments = [];
    if (!filename) {
        const ext = mimeType.startsWith('image/')
            ? (mimeType.split('/')[1] || 'bin').replace('jpeg', 'jpg')
            : 'bin';
        filename = (isInlineImage || contentId ? 'inline_' : 'attachment_') +
            (result.attachments.length + 1) +
            '.' +
            ext;
    }
    filename = decodeImapHeader(filename);
    let base64Content = '';
    const encoding = (transferEncoding || '').toLowerCase().trim();
    if (encoding === 'base64') {
        base64Content = rawBody.replace(/[\r\n\s]/g, '');
    }
    else {
        let rawBin = rawBody;
        if (encoding === 'quoted-printable') {
            let qp = rawBody.replace(/=\r?\n/g, '');
            qp = qp.replace(/=([0-9A-F]{2})/gi, (m, hex) => String.fromCharCode(parseInt(hex, 16)));
            rawBin = qp;
        }
        base64Content = btoa(rawBin);
    }
    const isInline = isInlineImage ||
        dispositionLower.includes('inline') ||
        (!!contentId && !dispositionLower.includes('attachment'));
    if (!isInline) {
        result.hasAttachment = true;
    }
    result.attachments.push({
        filename,
        mimeType: mimeType || 'application/octet-stream',
        content: base64Content,
        size: Math.round((base64Content.length * 3) / 4),
        contentId: contentId || undefined,
        isInline,
    });
    return true;
}
function parseBodyPart(body, contentType, transferEncoding, result, disposition = '', rawContentId = '') {
    const cType = contentType.toLowerCase();
    if (cType.includes('multipart/')) {
        const boundaryMatch = contentType.match(/boundary="?([^";\s]+)"?/i);
        if (!boundaryMatch) {
            result.text = body;
            return;
        }
        const boundary = boundaryMatch[1];
        const parts = body.split('--' + boundary);
        for (const part of parts) {
            const trimmed = part.trim();
            if (!trimmed || trimmed === '--')
                continue;
            const subSplit = trimmed.search(/\r?\n\r?\n/);
            if (subSplit < 0)
                continue;
            const subHeaderRaw = trimmed.substring(0, subSplit);
            const subBodyRaw = trimmed.substring(subSplit).replace(/^\r?\n\r?\n/, '');
            const subHeaders = parseHeaders(subHeaderRaw);
            const subCType = subHeaders['content-type'] || '';
            const subCEncoding = subHeaders['content-transfer-encoding'] || '';
            const subDisposition = subHeaders['content-disposition'] || '';
            const subContentId = subHeaders['content-id'] || '';
            const subMimeType = subCType.split(';')[0].trim().toLowerCase();
            if (subMimeType.startsWith('multipart/') && !subDisposition.toLowerCase().includes('attachment')) {
                parseBodyPart(subBodyRaw, subCType, subCEncoding, result);
                continue;
            }
            if (collectAttachmentPart(subBodyRaw, subCType, subCEncoding, subDisposition, subContentId, result)) {
                continue;
            }
            parseBodyPart(subBodyRaw, subCType, subCEncoding, result, subDisposition, subContentId);
        }
    }
    else {
        if (collectAttachmentPart(body, contentType, transferEncoding, disposition, rawContentId, result)) {
            return;
        }
        let decoded = body;
        const encoding = transferEncoding.toLowerCase().trim();
        const charsetMatch = contentType.match(/charset="?([^";\s]+)"?/i);
        const charset = charsetMatch ? charsetMatch[1] : 'utf-8';
        if (encoding === 'base64') {
            try {
                const cleaned = body.replace(/[\r\n\s]/g, '');
                const bin = atob(cleaned);
                const bytes = latin1ToBytes(bin);
                decoded = decodeBytesWithCharset(bytes, charset);
            }
            catch {
                decoded = decodeBytesWithCharset(latin1ToBytes(body), charset);
            }
        }
        else if (encoding === 'quoted-printable') {
            let qp = body.replace(/=\r?\n/g, '');
            qp = qp.replace(/=([0-9A-F]{2})/gi, (m, hex) => {
                return String.fromCharCode(parseInt(hex, 16));
            });
            decoded = decodeBytesWithCharset(latin1ToBytes(qp), charset);
        }
        else {
            decoded = decodeBytesWithCharset(latin1ToBytes(body), charset);
        }
        if (cType.includes('text/html')) {
            result.html = decoded;
        }
        else if (cType.includes('text/plain') || !result.text) {
            result.text = decoded;
        }
    }
}
