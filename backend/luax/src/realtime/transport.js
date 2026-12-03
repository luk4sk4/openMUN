// Socket.IO tuned for what OpenMUN sends: thousands of small JSON pushes a second, never binary.
// Under load most of the server's time goes to writing to sockets (docs/RESULTADOS_CARGA.md,
// «Optimización del transporte»), so both changes cut work per message, not features.
const path = require('node:path');
const parser = require('socket.io-parser');

// The engine.io that socket.io itself loads (its own copy if it nests one), so the patch reaches it.
const engine = require(require.resolve('engine.io', { paths: [path.dirname(require.resolve('socket.io'))] }));

// 1. One write per batch. While a socket's previous write is pending, engine.io queues what comes
// next and later sends the queue frame by frame: one system call per frame. A person following
// every committee (organization, conference-wide staff) gets dozens queued at once. Corking the
// connection around the queue sends it in a single write; the bytes and their order are the same.
function corkQueuedFrames(WebSocketTransport = engine.transports.websocket) {
  const proto = WebSocketTransport.prototype;
  if (proto.send.corksQueuedFrames) return;
  const send = proto.send;
  proto.send = function sendCorked(packets) {
    const raw = packets.length > 1 ? this.socket?._socket : null;
    if (!raw || typeof raw.cork !== 'function') return send.call(this, packets);
    raw.cork();
    try {
      return send.call(this, packets);
    } finally {
      raw.uncork();
    }
  };
  proto.send.corksQueuedFrames = true;
}

// 2. No binary search. The default encoder walks every outgoing object looking for Buffers before
// encoding it (a join answer holds the whole committee). The server never sends binary data (crisis
// images and documents go over HTTP), so every packet is encoded as text, as it already was.
// Decoding is unchanged: browsers keep the standard protocol both ways.
class TextOnlyEncoder extends parser.Encoder {
  encode(packet) {
    return [this.encodeAsString(packet)];
  }
}
const textParser = { ...parser, Encoder: TextOnlyEncoder };

module.exports = { corkQueuedFrames, textParser, TextOnlyEncoder };
