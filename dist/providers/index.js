export async function createProvider(name) {
    if (name === "local") {
        const { LocalOllamaProvider } = await import("./local-ollama.js");
        return new LocalOllamaProvider();
    }
    const { RemoteProvider } = await import("./remote.js");
    return new RemoteProvider(name);
}
//# sourceMappingURL=index.js.map