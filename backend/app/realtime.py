"""Realtime WebSocket hub.

Connections are accepted only after authentication (see ``app.main.websocket_endpoint``).
Broadcasts are filtered per connection: staff receive events only for their assigned
facilities, and every account is limited to a small number of simultaneous sockets.
"""
import asyncio
import json
from typing import List, Optional

from fastapi import WebSocket

MAX_CONNECTIONS_PER_USER = 5


class ConnectionManager:
    """Manages authenticated WebSocket connections for realtime scan and movement broadcasts."""

    def __init__(self):
        self.active_connections: List[tuple] = []  # (websocket, user)

    def count_for_user(self, user_id: str) -> int:
        return sum(1 for _, user in self.active_connections if user.id == user_id)

    async def connect(self, websocket: WebSocket, user):
        await websocket.accept()
        self.active_connections.append((websocket, user))

    def disconnect(self, websocket: WebSocket):
        self.active_connections = [(ws, u) for ws, u in self.active_connections if ws is not websocket]

    def _may_receive(self, user, location_id: Optional[str], roles: Optional[tuple]) -> bool:
        if roles is not None and user.role not in roles:
            return False
        if location_id is None:
            return True
        from app.rbac import staff_location_ids

        locations = staff_location_ids(user)
        return locations is None or location_id in locations

    async def broadcast(self, message: dict, location_id: Optional[str] = None, roles: Optional[tuple] = None):
        """Send ``message`` to every connection permitted to see ``location_id``."""
        dead_connections = []
        for connection, user in list(self.active_connections):
            if not self._may_receive(user, location_id, roles):
                continue
            try:
                await connection.send_text(json.dumps(message))
            except Exception:
                dead_connections.append(connection)
        for dead in dead_connections:
            self.disconnect(dead)


manager = ConnectionManager()
