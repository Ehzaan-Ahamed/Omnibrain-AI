export interface User {
  id: string;
  email: string;
  full_name: string;
  role: string;
  job_title: string;
  organization_id?: string | null;
  organization_name?: string | null;
  preferences: Record<string, any>;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_at: string;
  user: User;
}

export interface ModelInfo {
  model_id: string;
  provider_id: string;
  display_name: string;
  context_window: number | null;
  input_cost_per_1m: number | null;
  output_cost_per_1m: number | null;
  capabilities: string[];
  recommended_tasks: string[];
  pricing_note: string;
  configured?: boolean;
  observed_avg_latency_ms?: number | null;
  observed_calls?: number;
  benchmark_runs?: number;
  benchmark_avg_score?: number | null;
}

export interface ProviderInfo {
  provider_id: string;
  name: string;
  description: string;
  docs_url: string;
  env_var: string;
  configured?: boolean;
  credential_source?: 'user' | 'system' | 'none';
  key_hint?: string | null;
  custom_base_url?: string | null;
  is_enabled?: boolean;
  health_status?: string;
  health_message?: string;
  last_tested_at?: string | null;
  models: ModelInfo[];
}

export interface ModelSelection {
  provider_id: string;
  model_id: string;
}

export interface EvaluationItem {
  id: string;
  method: string;
  criteria_scores: Record<string, number | null>;
  overall_score: number | null;
  confidence: number;
  evidence: string[];
  limitations: string;
  evaluator_model?: string | null;
  notes?: string;
  created_at: string;
}

export interface ModelResponseItem {
  id: string;
  provider_id: string;
  model_id: string;
  model_label: string;
  status: 'completed' | 'failed' | 'unconfigured' | 'timeout' | 'pending';
  content: string;
  error_code?: string | null;
  error_message?: string | null;
  latency_ms: number | null;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  estimated_cost_usd: number | null;
  cost_basis: string;
  evaluations: EvaluationItem[];
  created_at: string;
}

export interface ConsensusClaim {
  id: string;
  statement: string;
  status: string;
  models: string[];
  support_count: number;
  total_models: number;
  has_citation: boolean;
  hedged?: boolean;
  evidence_note: string;
}

export interface ConsensusReport {
  id: string;
  synthesis_method: string;
  synthesizer_model: string | null;
  synthesized_answer: string;
  confidence: number;
  limitations: string;
  claims: ConsensusClaim[];
  agreements: Array<{
    id: string;
    statement: string;
    models: string[];
    support_ratio: number;
    has_citation: boolean;
    note: string;
  }>;
  disagreements: Array<{
    id: string;
    topic: string;
    reason: string;
    positions: Array<{ model: string; statement: string }>;
  }>;
  unsupported_claims: Array<{
    id: string;
    statement: string;
    model: string;
    reason: string;
  }>;
  model_count: number;
  created_at: string;
}

export interface SessionSummary {
  id: string;
  title: string;
  prompt: string;
  task_category: string;
  selected_models: ModelSelection[];
  tags: string[];
  response_count: number;
  completed_count: number;
  failed_count: number;
  total_tokens: number;
  estimated_cost_usd: number | null;
  created_at: string;
  updated_at: string;
}

export interface SessionDetail extends SessionSummary {
  system_prompt: string;
  parameters: Record<string, any>;
  responses: ModelResponseItem[];
  consensus: ConsensusReport | null;
  comparison_insights?: {
    common_terms: string[];
    unique_by_model: Record<string, string[]>;
    missing_info_notes: string[];
    agreements?: any[];
    disagreements?: any[];
    unsupported_claims?: any[];
  };
}

export interface DebateTurn {
  id: string;
  round_number: number;
  sequence: number;
  phase: string;
  provider_id: string;
  model_id: string;
  status: string;
  content: string;
  error_message?: string | null;
  latency_ms: number | null;
  tokens: number;
  created_at: string;
}

export interface DebateSession {
  id: string;
  topic: string;
  participants: ModelSelection[];
  total_rounds: number;
  status: string;
  unresolved_disagreements: any[];
  summary: string;
  turn_count?: number;
  turns?: DebateTurn[];
  created_at: string;
}

export interface BenchmarkDataset {
  id: string;
  name: string;
  description: string;
  domain: string;
  source_format: string;
  case_count: number;
  created_at: string;
  cases?: Array<{
    id: string;
    prompt: string;
    expected_answer: string;
    evaluation_type: string;
    domain: string;
  }>;
}

export interface BenchmarkExperiment {
  id: string;
  dataset_id: string;
  name: string;
  status: string;
  models_tested: ModelSelection[];
  config_snapshot: Record<string, any>;
  summary_by_model: Record<string, {
    provider_id: string;
    model_id: string;
    model_label: string;
    total_cases: number;
    completed: number;
    failed: number;
    passed: number;
    avg_score: number | null;
    pass_rate: number | null;
    avg_latency_ms: number | null;
    total_tokens: number;
    total_cost_usd: number | null;
  }>;
  created_at: string;
  results?: Array<{
    id: string;
    case_id: string;
    prompt: string;
    expected_answer: string;
    provider_id: string;
    model_id: string;
    status: string;
    output: string;
    error_message?: string | null;
    score: number | null;
    passed: boolean | null;
    evaluation_method: string;
    latency_ms: number | null;
    tokens: number;
    estimated_cost_usd: number | null;
  }>;
}

export interface ResearchProject {
  id: string;
  title: string;
  question: string;
  summary_markdown: string;
  summary_origin: string;
  status: string;
  source_count: number;
  claim_count: number;
  created_at: string;
  updated_at: string;
  sources?: Array<{
    id: string;
    title: string;
    url: string;
    excerpt: string;
    source_type: string;
    created_at: string;
  }>;
  claims?: Array<{
    id: string;
    claim_text: string;
    origin: string;
    origin_model?: string | null;
    support_status: string;
    evidence_notes: string;
    matched_source_ids: string[];
    confidence: number;
    created_at: string;
  }>;
  execution_errors?: Array<{ model: string; status: string; error?: string | null }>;
}
