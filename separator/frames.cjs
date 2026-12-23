// Messages with big sound buffers over a plain pipe: two lengths, a line of JSON, then the raw samples.
exports.send = (to, msg, arrays = []) => { const head = Buffer.from(JSON.stringify({ ...msg, arrays: arrays.map(a => a.length) })), size = Buffer.alloc(8); size.writeUInt32LE(head.length, 0); size.writeUInt32LE(arrays.reduce((n, a) => n + a.byteLength, 0), 4); to.write(size); to.write(head); for (const a of arrays) to.write(Buffer.from(a.buffer, a.byteOffset, a.byteLength)); };
exports.receive = (from, fn) => {
  let parts = [], have = 0; const take = n => { const all = Buffer.concat(parts), a = all.subarray(0, n); parts = [all.subarray(n)]; have -= n; return a; }; let size = null;
  from.on('data', d => {
    parts.push(d); have += d.length;
    for (;;) {
      if (!size) { if (have < 8) return; const h = take(8); size = [h.readUInt32LE(0), h.readUInt32LE(4)]; }
      if (have < size[0] + size[1]) return; const msg = JSON.parse(take(size[0])), body = take(size[1]), raw = new Uint8Array(body).buffer; size = null;
      let o = 0; fn(msg, msg.arrays.map(n => { const a = new Float32Array(raw, o, n); o += n * 4; return a; }));
    }
  });
};
