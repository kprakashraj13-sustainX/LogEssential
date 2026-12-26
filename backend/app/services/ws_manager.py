import asyncio

from fastapi import WebSocket


class ConnectionManager:
    def __init__(self) -> None:
        self.active_connections: list[WebSocket] = []

    async def connect(self, websocket: WebSocket) -> None:
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast(self, message: dict) -> None:
        dead: list[WebSocket] = []

        async def deliver(connection):
            try:
                await asyncio.wait_for(connection.send_json(message), 2)
            except Exception:
                dead.append(connection)

        await asyncio.gather(
            *(deliver(socket) for socket in list(self.active_connections))
        )
        for conn in dead:
            self.disconnect(conn)

    def broadcast_sync(self, message: dict) -> None:
        try:
            loop = asyncio.get_running_loop()
            loop.create_task(self.broadcast(message))
        except RuntimeError:
            pass


ws_manager = ConnectionManager()
