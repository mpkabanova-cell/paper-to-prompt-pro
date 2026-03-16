import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { gaps, text, instruction } = await req.json();
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    if (!gaps || !Array.isArray(gaps) || gaps.length === 0) {
      throw new Error("No gaps provided");
    }

    const gapList = gaps.map((g: any, i: number) => `${i + 1}. "${g.word}"`).join("\n");

    const systemPrompt = `You are an English language teaching assistant. Given an exercise text with gaps and the correct answers, generate alternative accepted answers and helpful hints for each gap.

Rules:
- Alternative answers should be grammatically correct substitutions that fit the context
- Include common misspellings or variations students might write (e.g., "don't" and "do not")
- Hints should be subtle — guide without giving away the answer
- Return valid JSON only, no markdown`;

    const userPrompt = `Exercise: ${instruction || "Fill in the gaps"}

Text:
${text}

Gaps with correct answers:
${gapList}

For each gap, return alternatives and a hint. Return JSON array:
[
  {
    "index": 0,
    "accepted": ["alternative1", "alternative2"],
    "hint": "short hint for student"
  }
]`;

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "return_answers",
              description: "Return alternative answers and hints for each gap",
              parameters: {
                type: "object",
                properties: {
                  answers: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        index: { type: "number" },
                        accepted: { type: "array", items: { type: "string" } },
                        hint: { type: "string" },
                      },
                      required: ["index", "accepted", "hint"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["answers"],
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "return_answers" } },
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Слишком много запросов, попробуйте позже" }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "Требуется пополнение баланса AI" }), {
          status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const t = await response.text();
      console.error("AI error:", response.status, t);
      throw new Error("AI gateway error");
    }

    const result = await response.json();
    const toolCall = result.choices?.[0]?.message?.tool_calls?.[0];
    
    let answers;
    if (toolCall?.function?.arguments) {
      const parsed = JSON.parse(toolCall.function.arguments);
      answers = parsed.answers;
    } else {
      // Fallback: try parsing content
      const content = result.choices?.[0]?.message?.content || "";
      const jsonMatch = content.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        answers = JSON.parse(jsonMatch[0]);
      } else {
        throw new Error("Could not parse AI response");
      }
    }

    return new Response(JSON.stringify({ answers }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("suggest-answers error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
