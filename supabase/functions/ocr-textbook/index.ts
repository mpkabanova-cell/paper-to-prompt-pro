import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { image_base64, mime_type } = await req.json();
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          {
            role: "system",
            content: `You are an OCR assistant for English language textbooks and worksheets. Given an image:

1. Extract all English text accurately
2. Identify individual exercises (numbered items like "1.", "2.", "Exercise 1", etc.)
3. Identify instructions (e.g., "Complete the sentences", "Fill in the gaps")
4. IMPORTANT: If you see blanks, underscores (___), dotted lines, or empty spaces where students should write answers, preserve them as underscores (___) in the text. These are gaps/blanks for fill-in exercises.
5. If the exercise has blanks/gaps, mark them clearly with underscores: ___

Return valid JSON with this structure:
{
  "full_text": "all extracted text with ___ for blanks",
  "exercises": [
    {
      "number": "1",
      "instruction": "instruction text if found",
      "text": "exercise text with ___ for any blanks"
    }
  ],
  "confidence": 0.0-1.0
}`
          },
          {
            role: "user",
            content: [
              { type: "text", text: "Extract text from this textbook/worksheet image. Preserve any blanks or gaps as ___." },
              {
                type: "image_url",
                image_url: {
                  url: `data:${mime_type || "image/jpeg"};base64,${image_base64}`
                }
              }
            ]
          }
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "ocr_result",
              description: "Return OCR results from textbook image",
              parameters: {
                type: "object",
                properties: {
                  full_text: { type: "string", description: "All extracted text, blanks shown as ___" },
                  exercises: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        number: { type: "string" },
                        instruction: { type: "string" },
                        text: { type: "string" }
                      },
                      required: ["number", "text"],
                      additionalProperties: false
                    }
                  },
                  confidence: { type: "number", description: "OCR confidence 0-1" }
                },
                required: ["full_text", "exercises", "confidence"],
                additionalProperties: false
              }
            }
          }
        ],
        tool_choice: { type: "function", function: { name: "ocr_result" } },
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Слишком много запросов, попробуйте позже" }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "Необходимо пополнить баланс AI" }), {
          status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const t = await response.text();
      console.error("AI gateway error:", response.status, t);
      throw new Error("AI gateway error");
    }

    const data = await response.json();
    const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
    
    if (toolCall) {
      const result = JSON.parse(toolCall.function.arguments);
      return new Response(JSON.stringify(result), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const content = data.choices?.[0]?.message?.content;
    if (content) {
      const parsed = JSON.parse(content);
      return new Response(JSON.stringify(parsed), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    throw new Error("No valid response from AI");
  } catch (e) {
    console.error("ocr-textbook error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
