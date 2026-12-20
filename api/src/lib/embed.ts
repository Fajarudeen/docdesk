import { pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";

// Runs locally on CPU: no second API key, no per-call cost.
let extractor: FeatureExtractionPipeline | null = null;

export async function embed(texts: string[]): Promise<number[][]> {
  extractor ??= await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
  const output = await extractor(texts, { pooling: "mean", normalize: true });
  return output.tolist() as number[][];
}
