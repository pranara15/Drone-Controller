"""
GestureFly - WebSocket Server Module
Manages client WebSocket connections using FastAPI.
Supports broadcasting real-time gesture updates to frontend visualizers.
"""

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from typing import List
import json
import sys
import os
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from utils import setup_logger

logger = setup_logger("websocket_server")

class ConnectionManager:
    """
    Manages active WebSocket connections, handles setup/teardown,
    and handles broadcasting payloads safely to all connected clients.
    """
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        """Accepts connection and tracks the socket client."""
        await websocket.accept()
        self.active_connections.append(websocket)
        logger.info(f"New client connected. Active connections: {len(self.active_connections)}")

    def disconnect(self, websocket: WebSocket):
        """Removes client socket on disconnect."""
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)
            logger.info(f"Client disconnected. Active connections: {len(self.active_connections)}")

    async def send_personal_message(self, message: str, websocket: WebSocket):
        """Sends message directly to a single socket."""
        try:
            await websocket.send_text(message)
        except Exception as e:
            logger.error(f"Error sending message to specific client: {e}")

    async def broadcast(self, message: dict):
        """
        Broadcasts a JSON payload to all active client connections.
        Handles failed connections dynamically.
        """
        if not self.active_connections:
            return
            
        message_str = json.dumps(message)
        disconnected_sockets = []
        
        for connection in self.active_connections:
            try:
                await connection.send_text(message_str)
            except Exception as e:
                logger.warning(f"Failed to send message to client. Queuing for removal: {e}")
                disconnected_sockets.append(connection)
                
        # Clean up dead sockets
        for socket in disconnected_sockets:
            self.disconnect(socket)

# Instantiate the global connection manager
manager = ConnectionManager()
