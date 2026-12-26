import asyncio
from contextlib import asynccontextmanager
from time import time

from fastapi import Depends, FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool

from app.api import (
    analytics,
    auth,
    evidence,
    incidents,
    logs,
    parsers,
    reports,
    sources,
)
from app.api import settings as settings_api
from app.auth.security import decode_token
from app.config import settings
from app.database import Base, SessionLocal, engine, get_db
from app.models import User
from app.seed import seed_initial_data
from app.services.ws_manager import ws_manager


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="LogEssential API",
    description=(
        "Universal Log Intelligence & Security Monitoring Platform. "
        "Collects heterogeneous logs, normalizes to OCSF, preserves SHA-256 raw evidence, "
        "and detects threats with Isolation Forest ML & correlation rules."
    ),
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(logs.router)
app.include_router(sources.router)
app.include_router(incidents.router)
app.include_router(parsers.router)
app.include_router(evidence.router)
app.include_router(analytics.router)
app.include_router(reports.router)
app.include_router(settings_api.router)


@app.get("/api/health", tags=["System"])
def health_check(db=Depends(get_db)):
    return {
        "status": "online",
        "service": "LogSentinel",
        "version": settings.APP_VERSION,
        "offline_mode": settings_api._get_bool(
            db, "offline_mode", settings.OFFLINE_MODE
        ),
    }


@app.websocket("/ws/alerts")
async def websocket_alerts(websocket: WebSocket):
    origin = websocket.headers.get("origin")
    if origin and origin not in settings.cors_origin_list:
        await websocket.close(code=1008)
        return
    await websocket.accept()

    def authorized(token):
        payload = decode_token(token)
        with SessionLocal() as db:
            user = db.get(User, int(payload["sub"]))
            if not user or not user.is_active:
                raise ValueError("Inactive")
        return payload["exp"]

    try:
        data = await asyncio.wait_for(websocket.receive_json(), 8)
        expiry = await run_in_threadpool(authorized, data["token"])
    except (
        HTTPException,
        KeyError,
        ValueError,
        TypeError,
        asyncio.TimeoutError,
        WebSocketDisconnect,
    ):
        await websocket.close(code=4401)
        return
    await ws_manager.connect(websocket)
    try:
        await websocket.send_json(
            {"type": "connected", "message": "LogEssential live stream active"}
        )
        while True:
            await asyncio.wait_for(websocket.receive_text(), max(0, expiry - time()))
            if time() >= expiry:
                break
            await websocket.send_json({"type": "pong"})
    except asyncio.TimeoutError:
        await websocket.close(code=4401)
    except WebSocketDisconnect:
        pass
    finally:
        ws_manager.disconnect(websocket)
