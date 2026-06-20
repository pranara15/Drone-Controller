/*
GestureFly - WebSocket Client Module
Manages WebSocket connections to the Python backend with automatic reconnection logic.
Updates HUD UI elements and forwards commands to the drone.
*/

class DroneWSClient {
    constructor(url, onMessageCallback, onStatusCallback) {
        this.url = url;
        this.onMessageCallback = onMessageCallback;
        this.onStatusCallback = onStatusCallback;
        
        this.socket = null;
        this.reconnectTimer = null;
        this.reconnectInterval = 2500; // Attempt reconnect every 2.5 seconds
        
        this.connect();
    }

    connect() {
        console.log(`Connecting to WebSocket at: ${this.url}`);
        this.socket = new WebSocket(this.url);

        this.socket.onopen = (event) => {
            console.log("WebSocket connection established successfully!");
            this.clearReconnectTimer();
            if (this.onStatusCallback) {
                this.onStatusCallback(true);
            }
        };

        this.socket.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                
                // If it is a heartbeat or initial status setup message, skip
                if (data.status && data.status === "connected") {
                    console.log("Handshake confirmed. Initial gesture: " + data.initial_gesture);
                    return;
                }

                // Normal gesture update packet
                if (data.gesture && this.onMessageCallback) {
                    this.onMessageCallback(data.gesture, data.timestamp);
                }
            } catch (err) {
                console.error("Failed to parse WebSocket message:", err);
            }
        };

        this.socket.onerror = (error) => {
            console.error("WebSocket encountered an error:", error);
            // Close event will handle reconnection
        };

        this.socket.onclose = (event) => {
            console.log("WebSocket connection closed. Scheduling reconnect...");
            if (this.onStatusCallback) {
                this.onStatusCallback(false);
            }
            this.scheduleReconnect();
        };
    }

    scheduleReconnect() {
        if (!this.reconnectTimer) {
            this.reconnectTimer = setTimeout(() => {
                this.reconnectTimer = null;
                this.connect();
            }, this.reconnectInterval);
        }
    }

    clearReconnectTimer() {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }

    send(message) {
        // Send utility to send heartbeats or debug flags back to server if needed
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(message);
        }
    }
}
