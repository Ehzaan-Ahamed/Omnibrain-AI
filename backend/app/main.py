import logging
import time
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1 import auth, benchmarks, debates, providers, research, sessions, workspace
from app.core.config import get_settings
from app.db.session import SessionLocal, init_db
from app.models.entities import ApiRequestLog

settings = get_settings()
logging.basicConfig(level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO))
logger = logging.getLogger("omnibrain")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    logger.info("OMNIBRAIN AI API started (env=%s)", settings.APP_ENV)
    yield
    logger.info("OMNIBRAIN AI API shutting down")


app = FastAPI(
    title="OMNIBRAIN AI API",
    description="Enterprise Multi-Model AI Intelligence, Evaluation, Benchmarking & Consensus Platform",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_and_logging_middleware(request: Request, call_next):
    started = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = int((time.perf_counter() - started) * 1000)

    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["X-Process-Time-Ms"] = str(elapsed_ms)

    rl_limit = getattr(request.state, "rate_limit_limit", None)
    rl_rem = getattr(request.state, "rate_limit_remaining", None)
    if rl_limit is not None:
        response.headers["X-RateLimit-Limit"] = str(rl_limit)
        response.headers["X-RateLimit-Remaining"] = str(rl_rem)

    # Record API-key authenticated requests into request log
    api_key_id = getattr(request.state, "api_key_id", None)
    if api_key_id:
        try:
            db = SessionLocal()
            from app.models.entities import ApiKey
            ak = db.query(ApiKey).filter(ApiKey.id == api_key_id).first()
            if ak:
                db.add(
                    ApiRequestLog(
                        user_id=ak.user_id,
                        api_key_id=api_key_id,
                        method=request.method,
                        path=request.url.path[:240],
                        status_code=response.status_code,
                        latency_ms=elapsed_ms,
                    )
                )
                db.commit()
            db.close()
        except Exception:
            logger.debug("Failed to record API request log", exc_info=True)

    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception):
    logger.exception("Unhandled server exception: %s", exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal server error occurred. Please try again."},
    )


api_v1 = APIRouter(prefix=settings.API_V1_PREFIX)
api_v1.include_router(auth.router)
api_v1.include_router(providers.router)
api_v1.include_router(sessions.router)
api_v1.include_router(debates.router)
api_v1.include_router(benchmarks.router)
api_v1.include_router(research.router)
api_v1.include_router(workspace.router)

app.include_router(api_v1)


@app.get("/health", tags=["System"])
def health_check():
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "version": "1.0.0",
        "environment": settings.APP_ENV,
    }
