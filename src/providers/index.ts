import type { AiProvider, ProviderName } from "../types.js";

export async function createProvider(name: ProviderName): Promise<AiProvider> {
  if (name === "local") {
    const { LocalOllamaProvider } = await import("./local-ollama.js");
    return new LocalOllamaProvider();
  }

  const { RemoteProvider } = await import("./remote.js");
  return new RemoteProvider(name);
}
