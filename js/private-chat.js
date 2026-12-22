import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_CONFIG, STICKERS } from './config.js';
import {
  toB64, fromB64, sha256Hex, deriveAesKey,
  encryptBytes, decryptBytes, encryptJson, decryptJson
} from './crypto.js';

const supabase = createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.publishableKey);

let activeKey = null;
let activeRoomHash = null;
let channel = null;
let mediaStream = null;
let recorder = null;
let chunks = [];

const escapeHtml = (s) =>
  String(s || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

async function uploadEncryptedMedia(fileOrBlob, mime, kind, author) {
  const raw = new Uint8Array(await fileOrBlob.arrayBuffer());
  const { iv, ct } = await encryptBytes(activeKey, raw);
  const path = `${activeRoomHash}/${crypto.randomUUID()}.bin`;

  const { error: upErr } = await supabase.storage
    .from(SUPABASE_CONFIG.bucket)
    .upload(path, new Blob([fromB64(ct)]), { contentType: 'application/octet-stream' });
  if (upErr) throw upErr;

  const packet = await encryptJson(activeKey, { kind, path, miv: iv, mime, author });
  const { error: dbErr } = await supabase
    .from(SUPABASE_CONFIG.table)
    .insert({ room_hash: activeRoomHash, ...packet });
  if (dbErr) throw dbErr;
}

async function downloadAndDecryptMedia(path, mivB64, mime) {
  const { data, error } = await supabase.storage.from(SUPABASE_CONFIG.bucket).download(path);
  if (error) throw error;
  const plain = await decryptBytes(activeKey, mivB64, toB64(await data.arrayBuffer()));
  return new Blob([plain], { type: mime || 'application/octet-stream' });
}

async function appendRow(row) {
  const feed = document.getElementById('secret-chat-feed');
  if (!feed) return;

  const box = document.createElement('div');
  box.className = 'inset-box';
  try {
    const payload = await decryptJson(activeKey, row.iv, row.ct);
    let bodyHtml = '';

    if (payload.kind === 'circle' || (payload.kind === 'media' && payload.mime?.startsWith('video/'))) {
      const blob = await downloadAndDecryptMedia(payload.path, payload.miv, payload.mime);
      const url = URL.createObjectURL(blob);
      const style = payload.kind === 'circle'
        ? 'width:150px;height:150px;border-radius:50%;object-fit:cover;'
        : 'max-width:260px;border-radius:6px;';
      bodyHtml = `<video src="${url}" controls playsinline style="${style}"></video>`;
    } else if (payload.kind === 'media') {
      const blob = await downloadAndDecryptMedia(payload.path, payload.miv, payload.mime);
      const url = URL.createObjectURL(blob);
      bodyHtml = `<img src="${url}" alt="вложение" style="max-width:260px;border-radius:6px;">`;
    } else {
      bodyHtml = escapeHtml(payload.text).replace(/:(xp|vhs|bliss):/g, (m) =>
        STICKERS[m] ? `<img src="${STICKERS[m]}" alt="${m}" style="height:22px;vertical-align:middle;">` : m
      );
    }

    const time = new Date(row.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    box.innerHTML = `<strong>${escapeHtml(payload.author || 'anon')}</strong> <span class="muted">${time}</span><p>${bodyHtml}</p>`;
  } catch {
    box.innerHTML = `<span class="muted">[неверный ключ или повреждённый пакет]</span>`;
  }
  feed.appendChild(box);
  feed.scrollTop = feed.scrollHeight;
}

export async function unlockRoom(roomId, passphrase) {
  activeRoomHash = await sha256Hex('room:' + roomId.trim());
  activeKey = await deriveAesKey(passphrase, roomId.trim());

  const feed = document.getElementById('secret-chat-feed');
  if (feed) feed.innerHTML = '';

  const { data, error } = await supabase
    .from(SUPABASE_CONFIG.table)
    .select('*')
    .eq('room_hash', activeRoomHash)
    .order('id', { ascending: true })
    .limit(100);
  if (error) throw error;

  for (const row of (data || [])) await appendRow(row);

  if (channel) await supabase.removeChannel(channel);
  channel = supabase
    .channel('room-' + activeRoomHash)
    .on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: SUPABASE_CONFIG.table,
      filter: `room_hash=eq.${activeRoomHash}`
    }, (payload) => appendRow(payload.new))
    .subscribe();
}

export async function sendEncryptedText(text, author) {
  if (!activeKey || !activeRoomHash) return;
  const packet = await encryptJson(activeKey, { kind: 'text', text, author });
  const { error } = await supabase
    .from(SUPABASE_CONFIG.table)
    .insert({ room_hash: activeRoomHash, ...packet });
  if (error) throw error;
}

export function bindChatUI() {
  document.getElementById('unlock-btn')?.addEventListener('click', async () => {
    const room = document.getElementById('room-id')?.value || '';
    const key = document.getElementById('room-key')?.value || '';
    if (!room.trim() || !key) return;
    await unlockRoom(room, key);
    const gate = document.getElementById('crypto-gate');
    if (gate) gate.style.display = 'none';
  });

  document.getElementById('secure-chat-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('secure-msg');
    const text = input?.value.trim();
    if (!text) return;
    const author = document.getElementById('session-badge')?.textContent || 'anon';
    await sendEncryptedText(text, author);
    input.value = '';
  });

  document.getElementById('media-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file || !activeKey) return;
    const author = document.getElementById('session-badge')?.textContent || 'anon';
    await uploadEncryptedMedia(file, file.type || 'application/octet-stream', 'media', author);
    e.target.value = '';
  });

  document.getElementById('circle-toggle-btn')?.addEventListener('click', async () => {
    const box = document.getElementById('circle-recorder');
    if (!box) return;
    const open = box.style.display === 'none';
    box.style.display = open ? 'block' : 'none';
    if (open && !mediaStream) {
      mediaStream = await navigator.mediaDevices.getUserMedia({ video: { width: 360, height: 360 }, audio: true });
      const preview = document.getElementById('circle-preview');
      if (preview) preview.srcObject = mediaStream;
    }
  });

  document.getElementById('rec-start')?.addEventListener('click', () => {
    if (!mediaStream) return;
    chunks = [];
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus') ? 'video/webm;codecs=vp8,opus' : 'video/webm';
    recorder = new MediaRecorder(mediaStream, { mimeType: mime });
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = async () => {
      if (!activeKey) return;
      const blob = new Blob(chunks, { type: mime });
      const author = document.getElementById('session-badge')?.textContent || 'anon';
      await uploadEncryptedMedia(blob, mime, 'circle', author);
    };
    recorder.start();
    document.getElementById('rec-start').disabled = true;
    document.getElementById('rec-stop').disabled = false;
  });

  document.getElementById('rec-stop')?.addEventListener('click', () => {
    recorder?.stop();
    document.getElementById('rec-start').disabled = false;
    document.getElementById('rec-stop').disabled = true;
  });

  document.getElementById('lock-chat-btn')?.addEventListener('click', async () => {
    activeKey = null;
    activeRoomHash = null;
    if (channel) { await supabase.removeChannel(channel); channel = null; }
    if (mediaStream) { mediaStream.getTracks().forEach((t) => t.stop()); mediaStream = null; }
    const feed = document.getElementById('secret-chat-feed');
    if (feed) feed.innerHTML = '';
    const gate = document.getElementById('crypto-gate');
    if (gate) gate.style.display = 'flex';
    const modal = document.getElementById('secret-chat-modal');
    if (modal) modal.style.display = 'none';
  });
}

bindChatUI();