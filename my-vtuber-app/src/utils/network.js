import Peer from 'peerjs';

export class NetworkService {
  constructor() {
    this.peer = null;
    this.conn = null;
    this.call = null;
    this.localStream = null;
    this.callbacks = {
      onData: () => {},
      onStream: () => {},
      onOpen: () => {},
      onClose: () => {}
    };
  }

  init(onId) {
    // Initialize PeerJS
    this.peer = new Peer();

    this.peer.on('open', (id) => {
      console.log('My Peer ID is: ' + id);
      if (onId) onId(id);
    });

    // Handle incoming data connection
    this.peer.on('connection', (conn) => {
      this.setupConnection(conn);
    });

    // Handle incoming call (Audio)
    this.peer.on('call', (call) => {
        console.log('Incoming call...');
        // Answer automatically with audio stream if available
        if (this.localStream) {
            call.answer(this.localStream);
            this.setupCall(call);
        }
    });
  }

  setLocalStream(stream) {
      this.localStream = stream;
  }

  connect(remotePeerId) {
      if (!this.peer) return;

      // Connect Data
      const conn = this.peer.connect(remotePeerId, {
          reliable: false, // UDP-like for low latency
          serialization: 'json'
      });
      this.setupConnection(conn);

      // Connect Audio
      if (this.localStream) {
          const call = this.peer.call(remotePeerId, this.localStream);
          this.setupCall(call);
      }
  }

  setupConnection(conn) {
      this.conn = conn;

      conn.on('open', () => {
          console.log('Data connection established');
          this.callbacks.onOpen();
      });

      conn.on('data', (data) => {
          this.callbacks.onData(data);
      });

      conn.on('close', () => {
          console.log('Data connection closed');
          this.callbacks.onClose();
      });

      conn.on('error', (err) => {
        console.error("Connection error:", err);
      });
  }

  setupCall(call) {
      this.call = call;
      call.on('stream', (remoteStream) => {
          console.log('Received remote stream');
          this.callbacks.onStream(remoteStream);
      });

      call.on('error', (err) => {
        console.error("Call error:", err);
      });
  }

  sendData(data) {
      if (this.conn && this.conn.open) {
          this.conn.send(data);
      }
  }

  on(event, callback) {
      if (event === 'data') this.callbacks.onData = callback;
      if (event === 'stream') this.callbacks.onStream = callback;
      if (event === 'open') this.callbacks.onOpen = callback;
      if (event === 'close') this.callbacks.onClose = callback;
  }
}
