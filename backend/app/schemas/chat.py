from typing import List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


class ChatHistoryItem(BaseModel):
    """Single historical turn supplied by the client for multi-turn context."""

    role: Literal["user", "assistant"] = Field(
        ..., description="Speaker role in conversation history"
    )
    content: str = Field(
        ..., min_length=1, max_length=2000, description="Message text content"
    )

    @field_validator("content")
    @classmethod
    def validate_content(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("History message content cannot be blank.")
        return cleaned


class ChatPageContext(BaseModel):
    """Non-sensitive UI navigation context (strictly no incident IDs or PII)."""

    pathname: Optional[str] = Field(
        None,
        max_length=100,
        description="Current patient page route such as '/' or '/tracking'",
    )


class ChatRequest(BaseModel):
    """Incoming patient support chat payload."""

    message: str = Field(
        ..., min_length=1, max_length=1000, description="User question or message"
    )
    history: List[ChatHistoryItem] = Field(
        default_factory=list,
        max_length=12,
        description="Recent conversation turns for follow-up context",
    )
    context: Optional[ChatPageContext] = Field(
        None, description="Optional non-PII UI page context"
    )

    @field_validator("message")
    @classmethod
    def validate_message(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message cannot be empty or whitespace only.")
        return cleaned


class ChatResponse(BaseModel):
    """Chatbot response payload with medical disclaimer and fallback flag."""

    reply: str = Field(..., description="Assistant answer grounded in CuraNode features")
    disclaimer: str = Field(
        ..., description="Short safety notice clarifying non-clinical scope"
    )
    fallback: bool = Field(
        False,
        description="True when a graceful fallback reply is returned due to AI unavailability",
    )
