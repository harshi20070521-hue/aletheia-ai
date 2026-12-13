-- =============================================================================
-- Aletheia — Research Agent for AGI & Beyond
-- Complete Supabase PostgreSQL Schema, RLS Policies, Triggers & Storage Setup
--
-- Safe to execute multiple times (idempotent, non-destructive).
-- Run this script once in your Supabase Dashboard -> SQL Editor.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Helper Trigger Function: Automatic updated_at Timestamps
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.aletheia_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. User Profiles (1:1 with auth.users)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 2 AND char_length(full_name) <= 120),
  email text NOT NULL,
  display_name text NOT NULL CHECK (char_length(trim(display_name)) >= 2 AND char_length(display_name) <= 120),
  specialization text NOT NULL DEFAULT '' CHECK (char_length(specialization) <= 200),
  avatar_path text,
  avatar_mime text CHECK (avatar_mime IS NULL OR avatar_mime IN ('image/jpeg', 'image/png', 'image/webp')),
  avatar_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(lower(email));

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.aletheia_set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. User Preferences (1:1 with auth.users)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  sources jsonb NOT NULL DEFAULT '{"arxiv": true, "openalex": true, "semanticScholar": true, "crossref": true}'::jsonb,
  max_papers integer NOT NULL DEFAULT 8 CHECK (max_papers >= 4 AND max_papers <= 12),
  research_depth text NOT NULL DEFAULT 'standard' CHECK (research_depth IN ('standard', 'deep')),
  citation_format text NOT NULL DEFAULT 'bibtex' CHECK (citation_format IN ('bibtex', 'apa', 'ieee')),
  require_contradiction_check boolean NOT NULL DEFAULT true,
  notify_new_citations boolean NOT NULL DEFAULT true,
  reduce_motion boolean NOT NULL DEFAULT false,
  high_legibility_serif boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS trg_user_preferences_updated_at ON public.user_preferences;
CREATE TRIGGER trg_user_preferences_updated_at
  BEFORE UPDATE ON public.user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.aletheia_set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Research Sessions & History
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.research_sessions (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question text NOT NULL CHECK (char_length(trim(question)) >= 1 AND char_length(question) <= 1000),
  stage text NOT NULL DEFAULT 'planning' CHECK (
    stage IN (
      'idle',
      'planning',
      'searching',
      'retrieving_papers',
      'analyzing_evidence',
      'comparing_findings',
      'identifying_gaps',
      'generating_hypotheses',
      'verifying_citations',
      'generating_report',
      'completed',
      'partially_completed',
      'failed',
      'cancelled'
    )
  ),
  completed_stages jsonb NOT NULL DEFAULT '[]'::jsonb,
  status_message text NOT NULL DEFAULT '',
  plan jsonb,
  source_statuses jsonb NOT NULL DEFAULT '[]'::jsonb,
  papers_retrieved_count integer NOT NULL DEFAULT 0 CHECK (papers_retrieved_count >= 0),
  key_themes jsonb NOT NULL DEFAULT '[]'::jsonb,
  insights jsonb NOT NULL DEFAULT '[]'::jsonb,
  evidence_claims jsonb NOT NULL DEFAULT '[]'::jsonb,
  tabs jsonb NOT NULL DEFAULT '{"summary":"","findings":"","gaps":"","hypotheses":""}'::jsonb,
  activity jsonb NOT NULL DEFAULT '[]'::jsonb,
  error jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_research_sessions_user_created
  ON public.research_sessions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_research_sessions_user_stage
  ON public.research_sessions(user_id, stage);
CREATE INDEX IF NOT EXISTS idx_research_sessions_user_completed
  ON public.research_sessions(user_id, completed_at DESC)
  WHERE stage = 'completed';

DROP TRIGGER IF EXISTS trg_research_sessions_updated_at ON public.research_sessions;
CREATE TRIGGER trg_research_sessions_updated_at
  BEFORE UPDATE ON public.research_sessions
  FOR EACH ROW EXECUTE FUNCTION public.aletheia_set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. Academic Papers & Citations (per Research Session)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.academic_papers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL REFERENCES public.research_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  paper_key text NOT NULL,
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  short_label text NOT NULL,
  title text NOT NULL,
  authors jsonb NOT NULL DEFAULT '[]'::jsonb,
  authors_display text NOT NULL DEFAULT '',
  publication_date text,
  year text NOT NULL DEFAULT '',
  abstract text,
  doi text,
  arxiv_id text,
  venue text,
  source_url text NOT NULL DEFAULT '',
  open_access_url text,
  citation_count integer,
  source text NOT NULL,
  retrieved_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  evidence_availability text NOT NULL DEFAULT 'metadata_only' CHECK (
    evidence_availability IN ('full_text', 'abstract', 'metadata_only')
  ),
  full_text_availability boolean NOT NULL DEFAULT false,
  relevance_score double precision,
  verification_status text NOT NULL DEFAULT 'Source retrieved',
  verified_by_crossref boolean,
  extracted_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  citation_audit jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (session_id, paper_key)
);

CREATE INDEX IF NOT EXISTS idx_academic_papers_session_pos
  ON public.academic_papers(session_id, position ASC);
CREATE INDEX IF NOT EXISTS idx_academic_papers_user
  ON public.academic_papers(user_id);
CREATE INDEX IF NOT EXISTS idx_academic_papers_doi
  ON public.academic_papers(doi) WHERE doi IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 6. Research Reports (1:1 with Research Session)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.research_reports (
  session_id text PRIMARY KEY REFERENCES public.research_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  subtitle text NOT NULL DEFAULT '',
  question text NOT NULL,
  executive_summary text NOT NULL DEFAULT '',
  objectives text NOT NULL DEFAULT '',
  search_methodology text NOT NULL DEFAULT '',
  sources_searched jsonb NOT NULL DEFAULT '[]'::jsonb,
  queries_used jsonb NOT NULL DEFAULT '[]'::jsonb,
  papers_retrieved_count integer NOT NULL DEFAULT 0 CHECK (papers_retrieved_count >= 0),
  papers_analyzed_count integer NOT NULL DEFAULT 0 CHECK (papers_analyzed_count >= 0),
  literature_findings jsonb NOT NULL DEFAULT '[]'::jsonb,
  comparative_summary text NOT NULL DEFAULT '',
  scientific_uncertainties jsonb NOT NULL DEFAULT '[]'::jsonb,
  limitations text NOT NULL DEFAULT '',
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_research_reports_user
  ON public.research_reports(user_id);

DROP TRIGGER IF EXISTS trg_research_reports_updated_at ON public.research_reports;
CREATE TRIGGER trg_research_reports_updated_at
  BEFORE UPDATE ON public.research_reports
  FOR EACH ROW EXECUTE FUNCTION public.aletheia_set_updated_at();

-- -----------------------------------------------------------------------------
-- 7. Knowledge Graphs (1:1 with Research Session)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.knowledge_graphs (
  session_id text PRIMARY KEY REFERENCES public.research_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  nodes jsonb NOT NULL DEFAULT '[]'::jsonb,
  edges jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_knowledge_graphs_user
  ON public.knowledge_graphs(user_id);

DROP TRIGGER IF EXISTS trg_knowledge_graphs_updated_at ON public.knowledge_graphs;
CREATE TRIGGER trg_knowledge_graphs_updated_at
  BEFORE UPDATE ON public.knowledge_graphs
  FOR EACH ROW EXECUTE FUNCTION public.aletheia_set_updated_at();

-- -----------------------------------------------------------------------------
-- 8. Study Comparisons (1:1 with Research Session)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.study_comparisons (
  session_id text PRIMARY KEY REFERENCES public.research_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  selected_paper_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  shared_findings jsonb NOT NULL DEFAULT '[]'::jsonb,
  methodological_differences jsonb NOT NULL DEFAULT '[]'::jsonb,
  areas_of_agreement jsonb NOT NULL DEFAULT '[]'::jsonb,
  areas_of_uncertainty jsonb NOT NULL DEFAULT '[]'::jsonb,
  contradictions jsonb NOT NULL DEFAULT '[]'::jsonb,
  common_limitations jsonb NOT NULL DEFAULT '[]'::jsonb,
  evidence_coverage_note text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_study_comparisons_user
  ON public.study_comparisons(user_id);

DROP TRIGGER IF EXISTS trg_study_comparisons_updated_at ON public.study_comparisons;
CREATE TRIGGER trg_study_comparisons_updated_at
  BEFORE UPDATE ON public.study_comparisons
  FOR EACH ROW EXECUTE FUNCTION public.aletheia_set_updated_at();

-- -----------------------------------------------------------------------------
-- 9. Research Gaps (per Research Session)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.research_gaps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL REFERENCES public.research_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  gap_key text NOT NULL,
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  category text NOT NULL,
  title text NOT NULL,
  description text NOT NULL,
  why_it_matters text NOT NULL DEFAULT '',
  existing_approaches text NOT NULL DEFAULT '',
  missing_evidence text NOT NULL DEFAULT '',
  potential_direction text NOT NULL DEFAULT '',
  evidence_strength text NOT NULL DEFAULT 'Moderate',
  supporting_paper_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  supporting_label text NOT NULL DEFAULT '',
  assessment_limitations text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (session_id, gap_key)
);

CREATE INDEX IF NOT EXISTS idx_research_gaps_session_pos
  ON public.research_gaps(session_id, position ASC);
CREATE INDEX IF NOT EXISTS idx_research_gaps_user
  ON public.research_gaps(user_id);

-- -----------------------------------------------------------------------------
-- 10. Generated Hypotheses (per Research Session)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.research_hypotheses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL REFERENCES public.research_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  hypothesis_key text NOT NULL,
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  code text NOT NULL,
  related_gap_id text,
  related_gap_title text,
  category text NOT NULL,
  title text NOT NULL,
  rationale text NOT NULL,
  supporting_paper_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  supporting_research text NOT NULL DEFAULT '',
  contradictory_evidence text,
  experiment text NOT NULL DEFAULT '',
  independent_variables text NOT NULL DEFAULT '',
  dependent_variables text NOT NULL DEFAULT '',
  expected_observations text NOT NULL DEFAULT '',
  evaluation_metrics text NOT NULL DEFAULT '',
  falsification_criteria text NOT NULL DEFAULT '',
  limitations text NOT NULL DEFAULT '',
  is_unverified_proposal boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (session_id, hypothesis_key)
);

CREATE INDEX IF NOT EXISTS idx_research_hypotheses_session_pos
  ON public.research_hypotheses(session_id, position ASC);
CREATE INDEX IF NOT EXISTS idx_research_hypotheses_user
  ON public.research_hypotheses(user_id);

-- -----------------------------------------------------------------------------
-- 11. Saved Library Collections & Items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.library_collections (
  id text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) >= 2 AND char_length(name) <= 80),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_library_collections_user_created
  ON public.library_collections(user_id, created_at ASC);

DROP TRIGGER IF EXISTS trg_library_collections_updated_at ON public.library_collections;
CREATE TRIGGER trg_library_collections_updated_at
  BEFORE UPDATE ON public.library_collections
  FOR EACH ROW EXECUTE FUNCTION public.aletheia_set_updated_at();

CREATE TABLE IF NOT EXISTS public.library_items (
  id text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('paper', 'finding', 'gap', 'hypothesis', 'report')),
  title text NOT NULL,
  subtitle text NOT NULL DEFAULT '',
  meta text NOT NULL DEFAULT '',
  collection_id text NOT NULL,
  session_id text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  saved_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_library_items_user_saved
  ON public.library_items(user_id, saved_at DESC);
CREATE INDEX IF NOT EXISTS idx_library_items_user_collection
  ON public.library_items(user_id, collection_id);

-- -----------------------------------------------------------------------------
-- 12. Per-User Usage Events (Quota & Abuse Protection)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.usage_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_usage_events_user_type_created
  ON public.usage_events(user_id, event_type, created_at DESC);

-- -----------------------------------------------------------------------------
-- 13. Automatic User Profile, Preferences & Starter Collections Trigger
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.aletheia_handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
  v_full_name text;
BEGIN
  v_email := COALESCE(NEW.email, '');
  v_full_name := NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')), '');
  IF v_full_name IS NULL OR char_length(v_full_name) < 2 THEN
    v_full_name := COALESCE(NULLIF(split_part(v_email, '@', 1), ''), 'Researcher');
    IF char_length(v_full_name) < 2 THEN
      v_full_name := 'Researcher';
    END IF;
  END IF;
  v_full_name := left(v_full_name, 120);

  INSERT INTO public.profiles (id, full_name, email, display_name, specialization)
  VALUES (NEW.id, v_full_name, v_email, v_full_name, '')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_preferences (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.library_collections (id, user_id, name)
  VALUES
    ('col-world-models', NEW.id, 'World Models & JEPA'),
    ('col-benchmarks', NEW.id, 'Reasoning Benchmarks'),
    ('col-oversight', NEW.id, 'Scalable Oversight')
  ON CONFLICT (user_id, id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.aletheia_handle_new_user();

-- -----------------------------------------------------------------------------
-- 14. Table Privileges & Row Level Security (RLS) on Every User-Owned Table
-- -----------------------------------------------------------------------------
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.profiles,
  public.user_preferences,
  public.research_sessions,
  public.academic_papers,
  public.research_reports,
  public.knowledge_graphs,
  public.study_comparisons,
  public.research_gaps,
  public.research_hypotheses,
  public.library_collections,
  public.library_items,
  public.usage_events
TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT TO authenticated USING (auth.uid() = id);
DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "profiles_delete_own" ON public.profiles;
CREATE POLICY "profiles_delete_own" ON public.profiles
  FOR DELETE TO authenticated USING (auth.uid() = id);

-- user_preferences
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "user_preferences_select_own" ON public.user_preferences;
CREATE POLICY "user_preferences_select_own" ON public.user_preferences
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "user_preferences_insert_own" ON public.user_preferences;
CREATE POLICY "user_preferences_insert_own" ON public.user_preferences
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "user_preferences_update_own" ON public.user_preferences;
CREATE POLICY "user_preferences_update_own" ON public.user_preferences
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "user_preferences_delete_own" ON public.user_preferences;
CREATE POLICY "user_preferences_delete_own" ON public.user_preferences
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- research_sessions
ALTER TABLE public.research_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "research_sessions_select_own" ON public.research_sessions;
CREATE POLICY "research_sessions_select_own" ON public.research_sessions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "research_sessions_insert_own" ON public.research_sessions;
CREATE POLICY "research_sessions_insert_own" ON public.research_sessions
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "research_sessions_update_own" ON public.research_sessions;
CREATE POLICY "research_sessions_update_own" ON public.research_sessions
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "research_sessions_delete_own" ON public.research_sessions;
CREATE POLICY "research_sessions_delete_own" ON public.research_sessions
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- academic_papers
ALTER TABLE public.academic_papers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "academic_papers_select_own" ON public.academic_papers;
CREATE POLICY "academic_papers_select_own" ON public.academic_papers
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "academic_papers_insert_own" ON public.academic_papers;
CREATE POLICY "academic_papers_insert_own" ON public.academic_papers
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.research_sessions s WHERE s.id = session_id AND s.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "academic_papers_update_own" ON public.academic_papers;
CREATE POLICY "academic_papers_update_own" ON public.academic_papers
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.research_sessions s WHERE s.id = session_id AND s.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "academic_papers_delete_own" ON public.academic_papers;
CREATE POLICY "academic_papers_delete_own" ON public.academic_papers
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- research_reports
ALTER TABLE public.research_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "research_reports_select_own" ON public.research_reports;
CREATE POLICY "research_reports_select_own" ON public.research_reports
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "research_reports_insert_own" ON public.research_reports;
CREATE POLICY "research_reports_insert_own" ON public.research_reports
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.research_sessions s WHERE s.id = session_id AND s.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "research_reports_update_own" ON public.research_reports;
CREATE POLICY "research_reports_update_own" ON public.research_reports
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.research_sessions s WHERE s.id = session_id AND s.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "research_reports_delete_own" ON public.research_reports;
CREATE POLICY "research_reports_delete_own" ON public.research_reports
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- knowledge_graphs
ALTER TABLE public.knowledge_graphs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "knowledge_graphs_select_own" ON public.knowledge_graphs;
CREATE POLICY "knowledge_graphs_select_own" ON public.knowledge_graphs
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "knowledge_graphs_insert_own" ON public.knowledge_graphs;
CREATE POLICY "knowledge_graphs_insert_own" ON public.knowledge_graphs
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.research_sessions s WHERE s.id = session_id AND s.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "knowledge_graphs_update_own" ON public.knowledge_graphs;
CREATE POLICY "knowledge_graphs_update_own" ON public.knowledge_graphs
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.research_sessions s WHERE s.id = session_id AND s.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "knowledge_graphs_delete_own" ON public.knowledge_graphs;
CREATE POLICY "knowledge_graphs_delete_own" ON public.knowledge_graphs
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- study_comparisons
ALTER TABLE public.study_comparisons ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "study_comparisons_select_own" ON public.study_comparisons;
CREATE POLICY "study_comparisons_select_own" ON public.study_comparisons
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "study_comparisons_insert_own" ON public.study_comparisons;
CREATE POLICY "study_comparisons_insert_own" ON public.study_comparisons
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.research_sessions s WHERE s.id = session_id AND s.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "study_comparisons_update_own" ON public.study_comparisons;
CREATE POLICY "study_comparisons_update_own" ON public.study_comparisons
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.research_sessions s WHERE s.id = session_id AND s.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "study_comparisons_delete_own" ON public.study_comparisons;
CREATE POLICY "study_comparisons_delete_own" ON public.study_comparisons
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- research_gaps
ALTER TABLE public.research_gaps ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "research_gaps_select_own" ON public.research_gaps;
CREATE POLICY "research_gaps_select_own" ON public.research_gaps
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "research_gaps_insert_own" ON public.research_gaps;
CREATE POLICY "research_gaps_insert_own" ON public.research_gaps
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.research_sessions s WHERE s.id = session_id AND s.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "research_gaps_update_own" ON public.research_gaps;
CREATE POLICY "research_gaps_update_own" ON public.research_gaps
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.research_sessions s WHERE s.id = session_id AND s.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "research_gaps_delete_own" ON public.research_gaps;
CREATE POLICY "research_gaps_delete_own" ON public.research_gaps
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- research_hypotheses
ALTER TABLE public.research_hypotheses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "research_hypotheses_select_own" ON public.research_hypotheses;
CREATE POLICY "research_hypotheses_select_own" ON public.research_hypotheses
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "research_hypotheses_insert_own" ON public.research_hypotheses;
CREATE POLICY "research_hypotheses_insert_own" ON public.research_hypotheses
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.research_sessions s WHERE s.id = session_id AND s.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "research_hypotheses_update_own" ON public.research_hypotheses;
CREATE POLICY "research_hypotheses_update_own" ON public.research_hypotheses
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.research_sessions s WHERE s.id = session_id AND s.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "research_hypotheses_delete_own" ON public.research_hypotheses;
CREATE POLICY "research_hypotheses_delete_own" ON public.research_hypotheses
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- library_collections
ALTER TABLE public.library_collections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "library_collections_select_own" ON public.library_collections;
CREATE POLICY "library_collections_select_own" ON public.library_collections
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "library_collections_insert_own" ON public.library_collections;
CREATE POLICY "library_collections_insert_own" ON public.library_collections
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "library_collections_update_own" ON public.library_collections;
CREATE POLICY "library_collections_update_own" ON public.library_collections
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "library_collections_delete_own" ON public.library_collections;
CREATE POLICY "library_collections_delete_own" ON public.library_collections
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- library_items
ALTER TABLE public.library_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "library_items_select_own" ON public.library_items;
CREATE POLICY "library_items_select_own" ON public.library_items
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "library_items_insert_own" ON public.library_items;
CREATE POLICY "library_items_insert_own" ON public.library_items
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "library_items_update_own" ON public.library_items;
CREATE POLICY "library_items_update_own" ON public.library_items
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "library_items_delete_own" ON public.library_items;
CREATE POLICY "library_items_delete_own" ON public.library_items
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- usage_events
ALTER TABLE public.usage_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "usage_events_select_own" ON public.usage_events;
CREATE POLICY "usage_events_select_own" ON public.usage_events
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "usage_events_insert_own" ON public.usage_events;
CREATE POLICY "usage_events_insert_own" ON public.usage_events
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 15. Supabase Storage Bucket & Policies for User Profile Pictures (avatars)
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  false,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "avatars_select_own" ON storage.objects;
CREATE POLICY "avatars_select_own" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "avatars_insert_own" ON storage.objects;
CREATE POLICY "avatars_insert_own" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "avatars_update_own" ON storage.objects;
CREATE POLICY "avatars_update_own" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "avatars_delete_own" ON storage.objects;
CREATE POLICY "avatars_delete_own" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
