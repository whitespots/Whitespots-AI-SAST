import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { parseFindings, parseReview } from "./json.js";
import { buildAnalysisPrompt, buildReviewPrompt } from "./prompts.js";
import { withRetries } from "./retry.js";
export class RemoteProvider {
    name;
    constructor(name) {
        this.name = name;
    }
    async analyze(region, options) {
        const response = await withRetries(() => this.complete(buildAnalysisPrompt(region), options), options.retries, options.timeoutMs);
        return parseFindings(response);
    }
    async review(finding, region, options) {
        const response = await withRetries(() => this.complete(buildReviewPrompt(finding, region), options), options.retries, options.timeoutMs);
        return parseReview(response);
    }
    async complete(prompt, options) {
        if (!options.apiKey) {
            throw new Error(`Missing API key for provider ${this.name}. Pass --api-key or set the provider environment variable.`);
        }
        if (this.name === "openai" || this.name === "grok" || this.name === "llama-remote") {
            const baseURL = this.baseUrl();
            const client = new OpenAI({
                apiKey: options.apiKey,
                baseURL,
                timeout: options.timeoutMs,
                maxRetries: 0
            });
            const completion = await client.chat.completions.create({
                model: options.model ?? this.defaultModel(),
                messages: [{ role: "user", content: prompt }],
                temperature: 0,
                response_format: { type: "json_object" }
            });
            return completion.choices[0]?.message.content ?? "{\"results\":[]}";
        }
        const anthropic = new Anthropic({
            apiKey: options.apiKey,
            timeout: options.timeoutMs,
            maxRetries: 0
        });
        const message = await anthropic.messages.create({
            model: options.model ?? "claude-3-5-sonnet-latest",
            max_tokens: 4096,
            temperature: 0,
            messages: [{ role: "user", content: prompt }]
        });
        return message.content
            .map((part) => part.type === "text" ? part.text : "")
            .join("");
    }
    baseUrl() {
        switch (this.name) {
            case "grok":
                return process.env.GROK_BASE_URL ?? "https://api.x.ai/v1";
            case "llama-remote":
                return process.env.LLAMA_REMOTE_BASE_URL;
            default:
                return undefined;
        }
    }
    defaultModel() {
        switch (this.name) {
            case "grok":
                return "grok-3";
            case "llama-remote":
                return "llama-3.1-70b-instruct";
            default:
                return "gpt-4.1";
        }
    }
}
//# sourceMappingURL=remote.js.map