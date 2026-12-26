import type { LLMProviderMode } from '../../../shared/types.js';
import { type AppConfig, resolveActiveProviderMode } from '../config.js';

export interface StructuredCompletionRequest {
  systemPrompt: string;
  userPrompt: string;
  timeoutMs: number;
}

export interface LLMProviderResult {
  providerMode: LLMProviderMode;
  rawJson: unknown;
}

export class LLMTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LLMTimeoutError';
  }
}

export class LLMProviderClient {
  constructor(private readonly config: AppConfig) {}

  getActiveMode(override?: 'auto' | 'mock' | 'live'): LLMProviderMode {
    return resolveActiveProviderMode(this.config, override);
  }

  async generateStructuredJson(
    request: StructuredCompletionRequest,
    override?: 'auto' | 'mock' | 'live'
  ): Promise<LLMProviderResult> {
    const mode = this.getActiveMode(override);
    if (mode === 'mock') {
      throw new Error('Mock mode active; callers must invoke deterministic local reasoning.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), request.timeoutMs);

    try {
      if (mode === 'openai') {
        return await this.callOpenAICompatible(request, controller.signal);
      }
      return await this.callGemini(request, controller.signal);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new LLMTimeoutError(`LLM request timed out after ${request.timeoutMs}ms (${mode}).`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  private async callOpenAICompatible(
    request: StructuredCompletionRequest,
    signal: AbortSignal
  ): Promise<LLMProviderResult> {
    const endpoint = `${this.config.openaiBaseUrl}/chat/completions`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.openaiApiKey}`
      },
      body: JSON.stringify({
        model: this.config.openaiModel,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: request.systemPrompt },
          { role: 'user', content: request.userPrompt }
        ]
      }),
      signal
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new Error(`OpenAI-compatible API error (${response.status}): ${errBody.slice(0, 300)}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('OpenAI-compatible API returned empty content.');
    }

    return {
      providerMode: 'openai',
      rawJson: extractJsonObject(content)
    };
  }

  private async callGemini(
    request: StructuredCompletionRequest,
    signal: AbortSignal
  ): Promise<LLMProviderResult> {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      this.config.geminiModel
    )}:generateContent?key=${encodeURIComponent(this.config.geminiApiKey)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: request.systemPrompt }]
        },
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json'
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: request.userPrompt }]
          }
        ]
      }),
      signal
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new Error(`Gemini API error (${response.status}): ${errBody.slice(0, 300)}`);
    }

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const content = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!content) {
      throw new Error('Gemini API returned empty content.');
    }

    return {
      providerMode: 'gemini',
      rawJson: extractJsonObject(content)
    };
  }
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Strip markdown code fences if a model wraps JSON output
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      return JSON.parse(fenced[1].trim());
    }
    throw new Error('Model response was not valid JSON.');
  }
}
