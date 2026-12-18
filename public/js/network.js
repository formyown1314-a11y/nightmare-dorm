// Lightweight WebSocket client wrapper for Nightmare Dorm (zero external deps).
(function (root) {
  class NetClient {
    constructor(handlers) {
      this.handlers = handlers || {};
      this.ws = null;
      this.connected = false;
      this.reconnectTimer = null;
    }

    connect() {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const basePath = location.pathname.endsWith('/')
        ? location.pathname
        : location.pathname.replace(/\/[^/]*$/, '/');
      const url = `${proto}//${location.host}${basePath}`;
      try {
        this.ws = new WebSocket(url);
      } catch (e) {
        this._scheduleReconnect();
        return;
      }

      this.ws.onopen = () => {
        this.connected = true;
        if (this.reconnectTimer) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
        if (this.handlers.onOpen) this.handlers.onOpen();
      };

      this.ws.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (this.handlers.onMessage) this.handlers.onMessage(msg);
      };

      this.ws.onclose = () => {
        this.connected = false;
        if (this.handlers.onClose) this.handlers.onClose();
        this._scheduleReconnect();
      };

      this.ws.onerror = () => {
        // onclose will trigger reconnect
      };
    }

    _scheduleReconnect() {
      if (this.reconnectTimer) return;
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        this.connect();
      }, 2500);
    }

    send(obj) {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify(obj));
      }
    }
  }

  root.ND_NET = { NetClient };
})(window);
