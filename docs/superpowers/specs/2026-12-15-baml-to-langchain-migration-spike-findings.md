# BAML -> LangChain/LangGraph migration — Task 1 spike findings

Status: spike complete, run against the real `gpt-5.2` model via `OPENAI_API_KEY` in `api/.env`.
Script: `api/scripts/dev/llm-streaming-spike.ts` (deleted after this doc was written, per the plan's Global Constraints — throwaway, not a kept test).
Versions resolved: `@langchain/core@1.5.5` (exactly one in the tree), `@langchain/openai@1.8.8`, `@langchain/langgraph@1.8.1`.

## Headline values (source of truth for later tasks)

- `FINAL_USE_RESPONSES_API`: **true**. Both the structured-output call and the LangGraph graph worked cleanly under `useResponsesApi: true`; the exit ladder's fallback to Chat Completions was not triggered.
- `STORE_PARAM_PATH`: `new ChatOpenAI({ zdrEnabled: true, ... })`. This constructor field is what disables storage — `@langchain/openai`'s Responses code path (`chat_models/responses.cjs`) maps `zdrEnabled: true` to `store: false` in the request it builds. Confirmed on the wire: both outgoing request bodies captured via a `configuration.fetch` override had `store: false`. There is no `store` constructor field directly on `ChatOpenAI`; `zdrEnabled` is the only path that reaches it for the Responses API.
- `STRUCTURED_OUTPUT_METHOD`: `'jsonSchema'` confirmed, **with a caveat that matters for Task 2+**: calling `.stream()` directly on `chatModel.withStructuredOutput(schema, {method:'jsonSchema', strict:true})` does **not** stream token-by-token — it produced exactly **one** chunk containing the already-complete parsed object. Token-level streaming only appeared when the same structured runnable was called with plain `.invoke()` *inside a LangGraph node*, and the **graph** was driven with `graph.stream(input, {streamMode: ['messages', 'updates']})`. That confirms Option A from the design doc is required as specified — relying on `.stream()` on the structured chain alone (without the graph) would not give the runtime chat path real token-level output.
- `PARSE_PARTIAL_JSON_SOURCE`: `@langchain/core/output_parsers` (named export `parsePartialJson`). Resolves and works correctly; no fallback to the `partial-json` package or a hand-written scanner is needed.
- `ZOD4_STRICT_OK`: **true**. `additionalProperties: false` is present at every nested object level, both in the standalone `toJsonSchema()` output and in the literal JSON Schema found on the wire inside the Responses API request body (`text.format.schema`).

## Retry/timeout defaults (Global Constraints)

- Runtime (`maxRetries: 1`, `timeout: 30_000`ms): used as-is in the spike's `ChatOpenAI` construction. The real call completed in ~1.3s with no retries and no timeout pressure. **No reason found to change these.**
- Ingestion (`maxRetries: 3`, `timeout: 60_000`ms): not exercised by this spike (no ingestion call site was run) — **confirmed unchanged by default, not actively validated**. Re-check when Task 6's ingestion port is built if larger KB pages show different latency characteristics.

## Risk table (design doc "Risks" section) — pass/fail/observation

| # | Risk | Verdict | Observation |
|---|---|---|---|
| 1 | `withStructuredOutput`'s default `method` may not stream text if it resolves to function-calling internally | **PASS** | Pinning `method: 'jsonSchema'` avoided function-calling entirely — captured request body's `tool_call_chunks` stayed empty throughout, and the Responses request used `text.format: {type: 'json_schema', ...}`, not `tools`. |
| 2 | `response_format` json_schema may not translate cleanly to Responses `text.format` under `useResponsesApi: true` | **PASS** | Captured request body: `text.format = {type:"json_schema", name:"extract", schema: {...}, strict:true}`. Translates cleanly. |
| 3 | Responses API chunk `content` may be a content-block array, not a string | **PASS (confirmed as predicted)** | Every `messages`-mode chunk had `content: [{type:"text", text:"...", index:0}]`, an array, never a bare string. Using the `.text` accessor (`msgChunk.text`) on the `AIMessageChunk`, as the design doc specifies, returned the right accumulated string in every case (`sawNonEmptyMessageText` was true from the first content-bearing chunk onward). |
| 4 | LangGraph `messages` mode may not emit tokens from inside a node's `.invoke()` call | **PASS** | The one-node graph's `generate` node called `structuredModel.invoke(...)` (not `.stream()`), yet `graph.stream(input, {streamMode:['messages','updates']})` still emitted 43 token-level `messages` events carrying the progressively-growing raw JSON text, plus exactly 1 `updates` event with the final parsed result. Confirms `config` propagation through `.invoke()` works without any extra wiring. |
| 5 | Zod 4 schema conversion may not produce `additionalProperties:false` under strict mode | **PASS** | Both the standalone `toJsonSchema()` call and the literal schema on the wire had `additionalProperties:false` at the top level and inside the nested `items` array's object schema. |
| 6 | `parsePartialJson`'s exact export location/behavior in the installed `@langchain/core` | **PASS** | Resolves at `@langchain/core/output_parsers`. Fed progressively-growing valid JSON prefixes of a string containing "città" and "perché" (real accented Italian text) — every prefix parsed correctly with the accented characters intact (e.g. `{"text":"La città di Trieste è"}`), no corruption, no throw. See the UTF-8 boundary note below for the one caveat. |

### UTF-8 chunk-boundary note (risk row 6, extended)

The design doc's "Risks" section frames this as *"a multi-byte UTF-8 sequence split across chunk boundaries"*. Two things came out of testing it directly:

1. **At the level the real pipeline actually operates (JS strings), this risk doesn't apply.** `msgChunk.text` is always a complete, valid JS string — the underlying `openai` SDK's HTTP/SSE layer reassembles raw bytes into text before LangChain ever sees it. Italian accented characters (à, è, ù, …) are single UTF-16 code units (BMP), so a JS string can never be sliced "mid-character" the way raw UTF-8 bytes can. Confirmed: feeding `parsePartialJson` any prefix-length cut of a valid Italian JS string worked correctly in every case tested.
2. **The byte-level failure mode is real only if something manually decodes raw bytes instead of relying on a persistent decoder.** To actually reproduce it, the spike manually split the UTF-8 *byte* encoding of `"la città è bella"` at an offset landing inside `à`'s 2-byte sequence (`0xC3 0xA0`) and decoded each half independently with `Buffer.toString('utf-8')` (no cross-chunk decoder state). Result: `parsePartialJson` did **not** throw — it silently absorbed the Unicode replacement character (`�`) produced by the naive decode (`{"text":"la citt�"}`). So if a future piece of code ever did this (e.g. hand-rolling byte-level stream handling instead of going through LangChain/the OpenAI SDK), the failure mode would be silent corruption, not a crash. This is not a concern for the architecture as designed — the assembler should only ever consume already-decoded `msgChunk.text` strings — but it's worth keeping in mind if anyone is ever tempted to bypass that and read raw response bytes directly.

## Other observations

- The one-shot `.stream()` call on the bare `withStructuredOutput(...)` runnable (outside the graph) returned a single chunk equal to the final parsed object — useful to know if anyone building the ingestion call sites (Task 6, non-streaming) is tempted to use `.stream()` there: there is no partial benefit to it outside a graph's `messages` mode, so ingestion should just use `.invoke()`.
- `AIMessageChunk.additional_kwargs.parsed` on the *final* accumulated message chunk already contained the fully-typed parsed object (`{text, items}`) — LangGraph/LangChain assembles the structured result from the token stream automatically at the end; the chatbot's own assembler only needs to do the field-level progressive parsing of `msgChunk.text`, not re-implement end-of-stream parsing.
- Captured request bodies had exactly the expected top-level keys (`model`, `stream`, `text`, `store`, `input`) — no unexpected fields leaking through `configuration.fetch`.

## Conclusion

No part of the exit ladder was triggered. Option A (LangGraph `messages` streamMode driving a node that calls a `withStructuredOutput(method:'jsonSchema')` runnable) works exactly as the design doc hoped, under the Responses API, with storage disabled via `zdrEnabled: true`, with a strict closed JSON Schema, and with `parsePartialJson` from `@langchain/core/output_parsers` handling the accumulating buffer correctly. Later tasks can proceed with Option A as the primary (and now only verified) implementation path.
