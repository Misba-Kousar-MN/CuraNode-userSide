import time
from collections import defaultdict, deque
from typing import Deque, Dict
from fastapi import APIRouter, HTTPException, Request, status

from app.schemas.chat import ChatRequest, ChatResponse
from app.services.chat_service import chat_service

router = APIRouter()

# Lightweight per-IP sliding-window rate limit (isolated to chatbot endpoint)
RATE_LIMIT_MAX_REQUESTS = 20
RATE_LIMIT_WINDOW_SECONDS = 60.0
_request_timestamps: Dict[str, Deque[float]] = defaultdict(deque)


def _enforce_rate_limit(client_key: str) -> None:
    now = time.monotonic()
    window = _request_timestamps[client_key]
    while window and (now - window[0]) > RATE_LIMIT_WINDOW_SECONDS:
        window.popleft()
    if len(window) >= RATE_LIMIT_MAX_REQUESTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many chat requests. Please wait a moment before sending another message.",
        )
    window.append(now)


@router.post(
    "/api/chat",
    response_model=ChatResponse,
    status_code=status.HTTP_200_OK,
    summary="CuraNode patient support AI chatbot",
    description="Isolated support chatbot explaining CuraNode patient-side features and troubleshooting without accessing live patient records.",
    responses={
        429: {"description": "Rate limit exceeded (local or upstream Gemini API)"},
        500: {"description": "Server configuration or internal error"},
        502: {"description": "Upstream Gemini API error or empty response"},
        503: {"description": "Upstream Gemini API temporarily unavailable"},
        504: {"description": "Upstream Gemini API timeout"},
    },
)
async def chat_with_assistant(request: Request, payload: ChatRequest) -> ChatResponse:
    """Handle patient support chat questions safely and independently from emergency triage."""
    client_host = request.client.host if request.client else "unknown"
    _enforce_rate_limit(client_host)
    return await chat_service.generate_reply(payload)
