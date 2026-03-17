import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceRoleKey);

    // Verify caller is admin
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No auth");
    const token = authHeader.replace("Bearer ", "");

    const anonClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || Deno.env.get("SUPABASE_ANON_KEY")!);
    const { data: { user } } = await anonClient.auth.getUser(token);
    if (!user) throw new Error("Not authenticated");

    const { data: isAdmin } = await supabase.from("user_roles").select("id").eq("user_id", user.id).eq("role", "admin").maybeSingle();
    if (!isAdmin) throw new Error("Not admin");

    // Gather stats using service role (bypasses RLS)
    const [
      { count: totalTeachers },
      { count: totalStudents },
      { count: totalAssignments },
      { count: totalClasses },
      { count: totalAttempts },
      { count: totalPublications },
      { data: aiUsage },
      { data: roles },
      { data: recentUsers },
      { data: assignments },
    ] = await Promise.all([
      supabase.from("user_roles").select("id", { count: "exact", head: true }).eq("role", "teacher"),
      supabase.from("user_roles").select("id", { count: "exact", head: true }).eq("role", "student"),
      supabase.from("assignments").select("id", { count: "exact", head: true }),
      supabase.from("classes").select("id", { count: "exact", head: true }),
      supabase.from("student_attempts").select("id", { count: "exact", head: true }),
      supabase.from("task_publications").select("id", { count: "exact", head: true }),
      supabase.from("ai_usage_log").select("*").order("created_at", { ascending: false }).limit(500),
      supabase.from("user_roles").select("user_id, role"),
      supabase.from("profiles").select("user_id, full_name, created_at").order("created_at", { ascending: false }).limit(50),
      supabase.from("assignments").select("id, title, teacher_id, task_type, status, created_at").order("created_at", { ascending: false }).limit(50),
    ]);

    // AI usage aggregation by day
    const aiByDay: Record<string, { count: number; cost_usd: number }> = {};
    const aiByUser: Record<string, { count: number; cost_usd: number; name?: string }> = {};
    const aiByAction: Record<string, { count: number; cost_usd: number }> = {};

    (aiUsage || []).forEach((log: any) => {
      const day = log.created_at?.substring(0, 10) || "unknown";
      if (!aiByDay[day]) aiByDay[day] = { count: 0, cost_usd: 0 };
      aiByDay[day].count++;
      aiByDay[day].cost_usd += Number(log.cost_usd) || 0;

      const uid = log.user_id;
      if (!aiByUser[uid]) aiByUser[uid] = { count: 0, cost_usd: 0 };
      aiByUser[uid].count++;
      aiByUser[uid].cost_usd += Number(log.cost_usd) || 0;

      const action = log.action || "unknown";
      if (!aiByAction[action]) aiByAction[action] = { count: 0, cost_usd: 0 };
      aiByAction[action].count++;
      aiByAction[action].cost_usd += Number(log.cost_usd) || 0;
    });

    // Enrich user names
    const userIds = Object.keys(aiByUser);
    if (userIds.length > 0) {
      const { data: profiles } = await supabase.from("profiles").select("user_id, full_name").in("user_id", userIds);
      profiles?.forEach((p: any) => {
        if (aiByUser[p.user_id]) aiByUser[p.user_id].name = p.full_name;
      });
    }

    const totalAiCostUsd = (aiUsage || []).reduce((s: number, l: any) => s + (Number(l.cost_usd) || 0), 0);

    return new Response(JSON.stringify({
      overview: {
        totalTeachers: totalTeachers || 0,
        totalStudents: totalStudents || 0,
        totalAssignments: totalAssignments || 0,
        totalClasses: totalClasses || 0,
        totalAttempts: totalAttempts || 0,
        totalPublications: totalPublications || 0,
        totalAiRequests: (aiUsage || []).length,
        totalAiCostUsd,
      },
      aiByDay: Object.entries(aiByDay).sort(([a], [b]) => b.localeCompare(a)),
      aiByUser: Object.entries(aiByUser).sort(([, a], [, b]) => (b as any).cost_usd - (a as any).cost_usd),
      aiByAction: Object.entries(aiByAction).sort(([, a], [, b]) => (b as any).count - (a as any).count),
      recentUsers: recentUsers || [],
      recentAssignments: assignments || [],
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e) {
    console.error("admin-stats error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
