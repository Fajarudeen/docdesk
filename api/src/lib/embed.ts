import { pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";

// Runs locally on CPU: no second API key, no per-call cost.
// The model files download once (from Hugging Face) on first use, then load from the local cache.
const MODEL = "Xenova/all-MiniLM-L6-v2"; // 384-dimensional vectors, matches chunks.embedding

// Keep the loading promise, not the result, so two jobs starting at once share one load.
let extractor: Promise<FeatureExtractionPipeline> | null = null;

function loadExtractor() {
  extractor ??= (async () => {
    console.log(`Loading embedding model ${MODEL} (the first run downloads it)...`);
    const started = Date.now();
    const model = await pipeline("feature-extraction", MODEL);
    console.log(`Embedding model ready in ${((Date.now() - started) / 1000).toFixed(1)}s`);
    return model;
  })().catch((err) => {
    extractor = null; // let the next job try again instead of caching the failure
    throw err;
  });
  return extractor;
}

export async function embed(texts: string[]): Promise<number[][]> {
  const model = await loadExtractor();
  const output = await model(texts, { pooling: "mean", normalize: true });
  return output.tolist() as number[][];
}
