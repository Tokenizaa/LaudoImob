import os
from functools import lru_cache
from typing import Literal

from fastapi import FastAPI, Header, HTTPException
from fastembed import TextEmbedding
from fastembed.common.model_description import ModelSource, PoolingType
from pydantic import BaseModel

MODEL_NAME = "intfloat/multilingual-e5-small"
MODEL_DIMENSIONS = 384
MODEL_FILE = "onnx/model_O4.onnx"
CACHE_DIR = os.getenv("FASTEMBED_CACHE_PATH", "/tmp/fastembed")
API_KEY = os.getenv("EMBEDDING_API_KEY", "")

app = FastAPI(title="LaudoImob Embedding Service", version="1.0.2")


class EmbeddingRequest(BaseModel):
    input: str | list[str]
    input_type: Literal["query", "passage"]
    model: str | None = None


def register_model() -> None:
    supported = {item["model"] for item in TextEmbedding.list_supported_models()}
    if MODEL_NAME not in supported:
        TextEmbedding.add_custom_model(
            model=MODEL_NAME,
            pooling=PoolingType.MEAN,
            normalization=True,
            sources=ModelSource(hf=MODEL_NAME),
            dim=MODEL_DIMENSIONS,
            model_file=MODEL_FILE,
            description="Multilingual E5 small embeddings for Portuguese and multilingual technical knowledge retrieval.",
            license="mit",
            size_in_gb=0.24,
        )


@lru_cache(maxsize=1)
def get_model() -> TextEmbedding:
    os.makedirs(CACHE_DIR, exist_ok=True)
    register_model()
    return TextEmbedding(
        model_name=MODEL_NAME,
        threads=int(os.getenv("OMP_NUM_THREADS", "1")),
        cache_dir=CACHE_DIR,
        enable_cpu_mem_arena=False,
    )


@app.get("/health")
def health():
    return {
        "status": "ok",
        "model": MODEL_NAME,
        "dimensions": MODEL_DIMENSIONS,
    }


@app.post("/v1/embeddings")
def create_embeddings(
    request: EmbeddingRequest,
    authorization: str | None = Header(default=None),
):
    if not API_KEY or authorization != f"Bearer {API_KEY}":
        raise HTTPException(status_code=401, detail="Unauthorized")

    if request.model and request.model != MODEL_NAME:
        raise HTTPException(status_code=400, detail=f"Unsupported model: {request.model}")

    texts = [request.input] if isinstance(request.input, str) else request.input
    if not texts or len(texts) > 32:
        raise HTTPException(status_code=400, detail="Provide between 1 and 32 input texts.")

    if any(not isinstance(text, str) or not text.strip() or len(text) > 24000 for text in texts):
        raise HTTPException(status_code=400, detail="Each input must be non-empty and at most 24000 characters.")

    prefix = "query: " if request.input_type == "query" else "passage: "
    prepared = [prefix + text.strip() for text in texts]

    try:
        vectors = list(get_model().embed(prepared, batch_size=1))
    except Exception as error:
        print(f"Embedding model failure: {type(error).__name__}: {str(error)[:500]}", flush=True)
        raise HTTPException(status_code=503, detail=f"Embedding model unavailable: {type(error).__name__}") from error

    if len(vectors) != len(texts):
        raise HTTPException(status_code=502, detail="Embedding provider returned an unexpected vector count.")

    data = []
    for index, vector in enumerate(vectors):
        values = vector.tolist()
        if len(values) != MODEL_DIMENSIONS:
            raise HTTPException(status_code=502, detail="Embedding provider returned an unexpected vector dimension.")
        data.append({"object": "embedding", "embedding": values, "index": index})

    return {"object": "list", "model": MODEL_NAME, "data": data}
