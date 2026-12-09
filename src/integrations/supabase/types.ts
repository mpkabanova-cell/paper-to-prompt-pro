export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      ai_usage_log: {
        Row: {
          action: string
          cost_usd: number | null
          created_at: string
          id: string
          metadata: Json | null
          model: string | null
          tokens_input: number | null
          tokens_output: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          cost_usd?: number | null
          created_at?: string
          id?: string
          metadata?: Json | null
          model?: string | null
          tokens_input?: number | null
          tokens_output?: number | null
          user_id: string
        }
        Update: {
          action?: string
          cost_usd?: number | null
          created_at?: string
          id?: string
          metadata?: Json | null
          model?: string | null
          tokens_input?: number | null
          tokens_output?: number | null
          user_id?: string
        }
        Relationships: []
      }
      assignment_folders: {
        Row: {
          created_at: string
          id: string
          parent_id: string | null
          teacher_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          parent_id?: string | null
          teacher_id: string
          title: string
        }
        Update: {
          created_at?: string
          id?: string
          parent_id?: string | null
          teacher_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignment_folders_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "assignment_folders"
            referencedColumns: ["id"]
          },
        ]
      }
      assignments: {
        Row: {
          audio_url: string | null
          created_at: string
          description: string | null
          difficulty_level: number | null
          folder_id: string | null
          grade_range: string | null
          grammar_topic: string | null
          id: string
          instruction: string | null
          settings_json: Json | null
          status: Database["public"]["Enums"]["assignment_status"]
          task_type: Database["public"]["Enums"]["task_type"]
          teacher_id: string
          text_body: string | null
          title: string
          updated_at: string
          word_bank_json: Json | null
        }
        ComputedFields: never
        Insert: {
          audio_url?: string | null
          created_at?: string
          description?: string | null
          difficulty_level?: number | null
          folder_id?: string | null
          grade_range?: string | null
          grammar_topic?: string | null
          id?: string
          instruction?: string | null
          settings_json?: Json | null
          status?: Database["public"]["Enums"]["assignment_status"]
          task_type?: Database["public"]["Enums"]["task_type"]
          teacher_id: string
          text_body?: string | null
          title: string
          updated_at?: string
          word_bank_json?: Json | null
        }
        Update: {
          audio_url?: string | null
          created_at?: string
          description?: string | null
          difficulty_level?: number | null
          folder_id?: string | null
          grade_range?: string | null
          grammar_topic?: string | null
          id?: string
          instruction?: string | null
          settings_json?: Json | null
          status?: Database["public"]["Enums"]["assignment_status"]
          task_type?: Database["public"]["Enums"]["task_type"]
          teacher_id?: string
          text_body?: string | null
          title?: string
          updated_at?: string
          word_bank_json?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "assignments_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "assignment_folders"
            referencedColumns: ["id"]
          },
        ]
      }
      audio_files: {
        Row: {
          duration_sec: number | null
          file_url: string
          id: string
          original_name: string | null
          teacher_id: string
          uploaded_at: string
        }
        ComputedFields: never
        Insert: {
          duration_sec?: number | null
          file_url: string
          id?: string
          original_name?: string | null
          teacher_id: string
          uploaded_at?: string
        }
        Update: {
          duration_sec?: number | null
          file_url?: string
          id?: string
          original_name?: string | null
          teacher_id?: string
          uploaded_at?: string
        }
        Relationships: []
      }
      class_students: {
        Row: {
          class_id: string
          id: string
          joined_at: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          class_id: string
          id?: string
          joined_at?: string
          student_id: string
        }
        Update: {
          class_id?: string
          id?: string
          joined_at?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_students_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
      classes: {
        Row: {
          created_at: string
          id: string
          invite_code: string
          teacher_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          invite_code?: string
          teacher_id: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          invite_code?: string
          teacher_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      gaps: {
        Row: {
          accepted_answers: Json | null
          assignment_id: string
          check_mode: string | null
          correct_answer: string
          created_at: string
          explanation_text: string | null
          gap_order: number
          hint_text: string | null
          id: string
          placeholder_text: string | null
          score_weight: number | null
        }
        ComputedFields: never
        Insert: {
          accepted_answers?: Json | null
          assignment_id: string
          check_mode?: string | null
          correct_answer: string
          created_at?: string
          explanation_text?: string | null
          gap_order?: number
          hint_text?: string | null
          id?: string
          placeholder_text?: string | null
          score_weight?: number | null
        }
        Update: {
          accepted_answers?: Json | null
          assignment_id?: string
          check_mode?: string | null
          correct_answer?: string
          created_at?: string
          explanation_text?: string | null
          gap_order?: number
          hint_text?: string | null
          id?: string
          placeholder_text?: string | null
          score_weight?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "gaps_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          full_name: string
          id: string
          interface_language: string | null
          organization_name: string | null
          teacher_invite_code: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id?: string
          interface_language?: string | null
          organization_name?: string | null
          teacher_invite_code?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id?: string
          interface_language?: string | null
          organization_name?: string | null
          teacher_invite_code?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      source_files: {
        Row: {
          file_type: string
          file_url: string
          id: string
          original_name: string | null
          teacher_id: string
          uploaded_at: string
        }
        ComputedFields: never
        Insert: {
          file_type: string
          file_url: string
          id?: string
          original_name?: string | null
          teacher_id: string
          uploaded_at?: string
        }
        Update: {
          file_type?: string
          file_url?: string
          id?: string
          original_name?: string | null
          teacher_id?: string
          uploaded_at?: string
        }
        Relationships: []
      }
      student_answers: {
        Row: {
          attempt_id: string
          created_at: string
          gap_id: string
          id: string
          is_correct: boolean | null
          student_answer: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          created_at?: string
          gap_id: string
          id?: string
          is_correct?: boolean | null
          student_answer?: string | null
        }
        Update: {
          attempt_id?: string
          created_at?: string
          gap_id?: string
          id?: string
          is_correct?: boolean | null
          student_answer?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "student_answers_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "student_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_answers_gap_id_fkey"
            columns: ["gap_id"]
            isOneToOne: false
            referencedRelation: "gaps"
            referencedColumns: ["id"]
          },
        ]
      }
      student_attempts: {
        Row: {
          attempt_number: number
          id: string
          max_score: number | null
          publication_id: string
          score: number | null
          started_at: string
          status: Database["public"]["Enums"]["attempt_status"]
          student_id: string
          submitted_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_number?: number
          id?: string
          max_score?: number | null
          publication_id: string
          score?: number | null
          started_at?: string
          status?: Database["public"]["Enums"]["attempt_status"]
          student_id: string
          submitted_at?: string | null
        }
        Update: {
          attempt_number?: number
          id?: string
          max_score?: number | null
          publication_id?: string
          score?: number | null
          started_at?: string
          status?: Database["public"]["Enums"]["attempt_status"]
          student_id?: string
          submitted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "student_attempts_publication_id_fkey"
            columns: ["publication_id"]
            isOneToOne: false
            referencedRelation: "task_publications"
            referencedColumns: ["id"]
          },
        ]
      }
      task_publications: {
        Row: {
          assignment_id: string
          attempts_limit: number | null
          available_from: string | null
          class_id: string | null
          deadline_at: string | null
          id: string
          published_at: string
          show_answers_mode: string | null
          student_id: string | null
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          assignment_id: string
          attempts_limit?: number | null
          available_from?: string | null
          class_id?: string | null
          deadline_at?: string | null
          id?: string
          published_at?: string
          show_answers_mode?: string | null
          student_id?: string | null
          teacher_id: string
        }
        Update: {
          assignment_id?: string
          attempts_limit?: number | null
          available_from?: string | null
          class_id?: string | null
          deadline_at?: string | null
          id?: string
          published_at?: string
          show_answers_mode?: string | null
          student_id?: string | null
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_publications_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_publications_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_students: {
        Row: {
          created_at: string
          id: string
          student_id: string
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          student_id: string
          teacher_id: string
        }
        Update: {
          created_at?: string
          id?: string
          student_id?: string
          teacher_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      find_class_by_invite_code: {
        Args: { _code: string }
        Returns: {
          id: string
          title: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_class_member: {
        Args: { _class_id: string; _user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "teacher" | "student" | "admin"
      assignment_status: "draft" | "published" | "archived"
      attempt_status: "in_progress" | "submitted" | "graded"
      task_type:
        | "fill_gaps"
        | "multiple_choice"
        | "drag_drop"
        | "matching"
        | "word_order"
        | "listening"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["teacher", "student", "admin"],
      assignment_status: ["draft", "published", "archived"],
      attempt_status: ["in_progress", "submitted", "graded"],
      task_type: [
        "fill_gaps",
        "multiple_choice",
        "drag_drop",
        "matching",
        "word_order",
        "listening",
      ],
    },
  },
} as const
