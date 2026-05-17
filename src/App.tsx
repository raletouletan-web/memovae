import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import { cn } from "./utils/cn";

type Mode =
  | "dashboard"
  | "text"
  | "lecture"
  | "mask"
  | "test"
  | "scores"
  | "history"
  | "jury"
  | "architecture";

type KeywordType = "action" | "metric" | "skill" | "exam";
type Readiness = "Prêt" | "Presque prêt" | "À retravailler";
type SessionType = "test" | "jury" | "practice";

type User = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
};

type Keyword = {
  word: string;
  normalized: string;
  type: KeywordType;
  weight: number;
  paragraphIndex: number;
};

type Segment = {
  id: string;
  index: number;
  title: string;
  text: string;
  wordCount: number;
  keywords: Keyword[];
};

type ParagraphScore = {
  index: number;
  score: number;
};

type SessionResult = {
  id: string;
  userId: string;
  type: SessionType;
  date: string;
  score: number;
  fidelity: number;
  readiness: Readiness;
  durationSec: number;
  missing: string[];
  missingKeywords: string[];
  additions: string[];
  paragraphScores: ParagraphScore[];
  advice: string[];
};

type WeakSegment = {
  segment: Segment;
  score: number;
};

type WordPair = {
  raw: string;
  normalized: string;
};

type SpeechRecognitionResultLike = {
  0: { transcript: string };
  isFinal: boolean;
};

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
};

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

const APP_NAME = "MémoVAE";
const WORD_LIMIT = 3000;
const STORAGE_KEYS = {
  user: "memovae:user",
  text: "memovae:text",
  history: "memovae:history",
  savedAt: "memovae:saved-at",
};

const SAMPLE_TEXT = `Bonjour Mesdames et Messieurs les membres du jury.

Je m'appelle Claire Martin et je présente aujourd'hui mon parcours dans le cadre de la Validation des Acquis de l'Expérience. Depuis huit ans, j'exerce des fonctions de coordination administrative et de gestion de projet dans le secteur médico-social. Mon rôle consiste à analyser les besoins, organiser les priorités, sécuriser les procédures et accompagner les équipes dans l'amélioration continue.

Dans mon poste actuel, je pilote un portefeuille de 42 dossiers actifs. J'ai mis en place un tableau de suivi partagé qui a réduit les retards de traitement de 28 %. Cette action m'a permis de développer des compétences solides en planification, communication professionnelle, gestion des risques et évaluation des résultats.

Je souhaite obtenir cette certification car elle reconnaît officiellement les responsabilités que j'assume déjà au quotidien. Mon expérience démontre ma capacité à coordonner des interlocuteurs variés, à argumenter mes décisions et à transformer les exigences du référentiel en pratiques opérationnelles fiables.`;

const ACTION_PREFIXES = [
  "analys",
  "pilot",
  "coordonn",
  "organis",
  "accompagn",
  "concoi",
  "concev",
  "deploi",
  "devel",
  "evalu",
  "securis",
  "anim",
  "form",
  "planifi",
  "ger",
  "manage",
  "argument",
  "transform",
  "amelior",
  "diagnost",
  "supervis",
  "negoci",
  "controle",
  "mesur",
  "redui",
];

const SKILL_TERMS = new Set([
  "competence",
  "competences",
  "communication",
  "gestion",
  "projet",
  "qualite",
  "securite",
  "risques",
  "budget",
  "equipe",
  "equipes",
  "management",
  "relation",
  "client",
  "clients",
  "diagnostic",
  "evaluation",
  "formation",
  "strategie",
  "audit",
  "planning",
  "procedure",
  "procedures",
  "indicateurs",
  "referentiel",
  "operationnelles",
  "responsabilites",
]);

const EXAM_TERMS = new Set([
  "vae",
  "jury",
  "certification",
  "rncp",
  "referentiel",
  "diplome",
  "experience",
  "acquis",
]);

const MASK_LEVELS = [10, 30, 50, 80] as const;
type MaskLevel = (typeof MASK_LEVELS)[number];

const DB_SCHEMA = `CREATE TABLE users (
  id UUID PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  full_name VARCHAR(180) NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE vae_texts (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(180) NOT NULL DEFAULT 'Présentation VAE',
  body TEXT NOT NULL,
  word_count INTEGER NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE text_segments (
  id UUID PRIMARY KEY,
  text_id UUID NOT NULL REFERENCES vae_texts(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  content TEXT NOT NULL,
  word_count INTEGER NOT NULL,
  weak_priority NUMERIC(5,2) NOT NULL DEFAULT 0
);

CREATE TABLE keywords (
  id UUID PRIMARY KEY,
  segment_id UUID NOT NULL REFERENCES text_segments(id) ON DELETE CASCADE,
  label VARCHAR(120) NOT NULL,
  normalized_label VARCHAR(120) NOT NULL,
  kind VARCHAR(40) NOT NULL,
  weight NUMERIC(4,2) NOT NULL DEFAULT 1
);

CREATE TABLE sessions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text_id UUID NOT NULL REFERENCES vae_texts(id) ON DELETE CASCADE,
  type VARCHAR(30) NOT NULL,
  transcript TEXT,
  score INTEGER NOT NULL,
  fidelity NUMERIC(5,2) NOT NULL,
  readiness VARCHAR(40) NOT NULL,
  duration_sec INTEGER NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE session_paragraph_scores (
  id UUID PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  segment_id UUID NOT NULL REFERENCES text_segments(id) ON DELETE CASCADE,
  score INTEGER NOT NULL,
  missing_words JSONB NOT NULL DEFAULT '[]'::jsonb,
  missing_keywords JSONB NOT NULL DEFAULT '[]'::jsonb
);`;

const API_ROUTES = [
  "POST /auth/register - creation de compte",
  "POST /auth/login - session JWT courte",
  "GET /texts/current - recuperation du texte actif",
  "PUT /texts/current - sauvegarde automatique du texte",
  "POST /texts/current/analyze - segmentation et extraction des mots strategiques",
  "POST /sessions - enregistrement d'un test oral ou jury",
  "GET /sessions - historique et progression",
  "GET /recommendations - passages faibles a retravailler",
];

const COMPONENT_MAP = [
  "AuthScreen",
  "DashboardScreen",
  "ImportTextScreen",
  "ActiveReadingScreen",
  "MaskedTextScreen",
  "OralTestScreen",
  "PerformanceScreen",
  "HistoryScreen",
  "JurySimulationScreen",
  "ArchitectureScreen",
];

function uid(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function normalizeWord(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’]/g, "'")
    .replace(/[^a-z0-9']/g, "");
}

function tokenize(value: string) {
  return value.match(/[A-Za-zÀ-ÖØ-öø-ÿ0-9'’-]+/g) ?? [];
}

function wordPairs(value: string): WordPair[] {
  return tokenize(value)
    .map((raw) => ({ raw, normalized: normalizeWord(raw) }))
    .filter((pair) => pair.normalized.length > 0);
}

function normalizedTokens(value: string) {
  return wordPairs(value).map((pair) => pair.normalized);
}

function countWords(value: string) {
  return normalizedTokens(value).length;
}

function limitTextToWords(value: string) {
  const chunks = value.match(/\S+|\s+/g) ?? [];
  let words = 0;
  let output = "";

  for (const chunk of chunks) {
    if (/\S/.test(chunk)) {
      words += 1;
    }

    if (words > WORD_LIMIT) {
      break;
    }

    output += chunk;
  }

  return output.trimEnd();
}

function splitTextIntoBlocks(text: string) {
  const paragraphs = text
    .split(/\n\s*\n/g)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  const source = paragraphs.length > 0 ? paragraphs : [text.trim()].filter(Boolean);

  return source.flatMap((paragraph) => {
    if (countWords(paragraph) <= 130) {
      return [paragraph];
    }

    const sentences = paragraph.match(/[^.!?;:]+[.!?;:]+|[^.!?;:]+$/g) ?? [paragraph];
    const blocks: string[] = [];
    let current = "";

    for (const sentence of sentences) {
      const next = `${current} ${sentence.trim()}`.trim();
      if (current && countWords(next) > 110) {
        blocks.push(current);
        current = sentence.trim();
      } else {
        current = next;
      }
    }

    if (current) {
      blocks.push(current);
    }

    return blocks.length > 0 ? blocks : [paragraph];
  });
}

function identifyKeywords(text: string, paragraphIndex: number): Keyword[] {
  const keywords = new Map<string, Keyword>();

  for (const pair of wordPairs(text)) {
    let type: KeywordType | null = null;
    let weight = 1;

    if (/\d/.test(pair.raw)) {
      type = "metric";
      weight = 1.7;
    } else if (ACTION_PREFIXES.some((prefix) => pair.normalized.startsWith(prefix))) {
      type = "action";
      weight = 1.45;
    } else if (SKILL_TERMS.has(pair.normalized)) {
      type = "skill";
      weight = 1.35;
    } else if (EXAM_TERMS.has(pair.normalized)) {
      type = "exam";
      weight = 1.25;
    }

    if (type && !keywords.has(pair.normalized)) {
      keywords.set(pair.normalized, {
        word: pair.raw,
        normalized: pair.normalized,
        type,
        weight,
        paragraphIndex,
      });
    }
  }

  return [...keywords.values()].sort((a, b) => b.weight - a.weight);
}

function buildSegments(text: string): Segment[] {
  return splitTextIntoBlocks(text).map((block, index) => {
    const firstWords = tokenize(block).slice(0, 6).join(" ");
    return {
      id: `segment-${index}`,
      index,
      title: firstWords ? `Idée ${index + 1} - ${firstWords}` : `Idée ${index + 1}`,
      text: block,
      wordCount: countWords(block),
      keywords: identifyKeywords(block, index),
    };
  });
}

function makeCountMap(words: string[]) {
  const map = new Map<string, number>();

  for (const word of words) {
    map.set(word, (map.get(word) ?? 0) + 1);
  }

  return map;
}

function coveredWordCount(source: string[], comparisonCounts: Map<string, number>) {
  const sourceCounts = makeCountMap(source);
  let covered = 0;

  sourceCounts.forEach((count, word) => {
    covered += Math.min(count, comparisonCounts.get(word) ?? 0);
  });

  return covered;
}

function findMissingWords(original: WordPair[], transcriptCounts: Map<string, number>, limit = 18) {
  const remaining = new Map(transcriptCounts);
  const seen = new Set<string>();
  const missing: string[] = [];

  for (const pair of original) {
    const available = remaining.get(pair.normalized) ?? 0;

    if (available > 0) {
      remaining.set(pair.normalized, available - 1);
    } else if (!seen.has(pair.normalized)) {
      seen.add(pair.normalized);
      missing.push(pair.raw);
    }

    if (missing.length >= limit) {
      break;
    }
  }

  return missing;
}

function findAdditions(transcript: WordPair[], originalCounts: Map<string, number>, limit = 18) {
  const remaining = new Map(originalCounts);
  const seen = new Set<string>();
  const additions: string[] = [];

  for (const pair of transcript) {
    const available = remaining.get(pair.normalized) ?? 0;

    if (available > 0) {
      remaining.set(pair.normalized, available - 1);
    } else if (!seen.has(pair.normalized)) {
      seen.add(pair.normalized);
      additions.push(pair.raw);
    }

    if (additions.length >= limit) {
      break;
    }
  }

  return additions;
}

function lcsLength(a: string[], b: string[]) {
  if (a.length === 0 || b.length === 0) {
    return 0;
  }

  let previous = new Array<number>(b.length + 1).fill(0);
  let current = new Array<number>(b.length + 1).fill(0);

  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = a[i - 1] === b[j - 1] ? previous[j - 1] + 1 : Math.max(previous[j], current[j - 1]);
    }

    [previous, current] = [current, previous];
    current.fill(0);
  }

  return previous[b.length];
}

function keywordCoverage(keywords: Keyword[], transcriptCounts: Map<string, number>) {
  if (keywords.length === 0) {
    return 1;
  }

  let total = 0;
  let matched = 0;

  for (const keyword of keywords) {
    total += keyword.weight;

    if ((transcriptCounts.get(keyword.normalized) ?? 0) > 0) {
      matched += keyword.weight;
    }
  }

  return total > 0 ? matched / total : 1;
}

function findMissingKeywords(keywords: Keyword[], transcriptCounts: Map<string, number>, limit = 14) {
  const seen = new Set<string>();
  const missing: string[] = [];

  for (const keyword of keywords.sort((a, b) => b.weight - a.weight)) {
    if ((transcriptCounts.get(keyword.normalized) ?? 0) === 0 && !seen.has(keyword.normalized)) {
      seen.add(keyword.normalized);
      missing.push(keyword.word);
    }

    if (missing.length >= limit) {
      break;
    }
  }

  return missing;
}

function readinessFromScore(score: number): Readiness {
  if (score >= 85) {
    return "Prêt";
  }

  if (score >= 70) {
    return "Presque prêt";
  }

  return "À retravailler";
}

function buildAdvice(result: Omit<SessionResult, "advice">, segments: Segment[]) {
  const advice: string[] = [];
  const weakest = [...result.paragraphScores].sort((a, b) => a.score - b.score)[0];

  if (weakest && weakest.score < 78) {
    const segment = segments.find((item) => item.index === weakest.index);
    advice.push(`Reprendre en priorité le paragraphe ${weakest.index + 1}${segment ? ` : ${segment.title}` : ""}.`);
  }

  if (result.missingKeywords.length > 0) {
    advice.push(`Verrouiller les mots clés suivants avant le prochain test : ${result.missingKeywords.slice(0, 5).join(", ")}.`);
  }

  if (result.additions.length > 8) {
    advice.push("Limiter les ajouts spontanés pour rester proche du référentiel et du texte préparé.");
  }

  if (result.score < 70) {
    advice.push("Utiliser le texte masqué à 30 %, puis refaire un test oral court sur les passages faibles.");
  } else if (result.score < 85) {
    advice.push("Passer en simulation jury de 5 minutes pour stabiliser le rythme et les transitions.");
  } else {
    advice.push("Maintenir le niveau avec une simulation jury complete et un dernier rappel des chiffres.");
  }

  return advice;
}

function analyzeTranscript({
  originalText,
  transcript,
  segments,
  sessionType,
  durationSec,
  userId,
}: {
  originalText: string;
  transcript: string;
  segments: Segment[];
  sessionType: SessionType;
  durationSec: number;
  userId: string;
}): SessionResult {
  const originalPairs = wordPairs(originalText);
  const transcriptPairs = wordPairs(transcript);
  const originalWords = originalPairs.map((pair) => pair.normalized);
  const transcriptWords = transcriptPairs.map((pair) => pair.normalized);
  const originalCounts = makeCountMap(originalWords);
  const transcriptCounts = makeCountMap(transcriptWords);
  const allKeywords = segments.flatMap((segment) => segment.keywords);
  const covered = coveredWordCount(originalWords, transcriptCounts);
  const coverageScore = originalWords.length > 0 ? covered / originalWords.length : 0;
  const orderScore = originalWords.length > 0 ? lcsLength(originalWords, transcriptWords) / originalWords.length : 0;
  const keywordScore = keywordCoverage(allKeywords, transcriptCounts);
  const extraCount = Math.max(0, transcriptWords.length - coveredWordCount(transcriptWords, originalCounts));
  const extraPenalty = Math.min(0.18, extraCount / Math.max(originalWords.length, 1) / 2);
  const fidelity = clamp(Math.round((coverageScore * 0.45 + orderScore * 0.25 + keywordScore * 0.3 - extraPenalty) * 100), 0, 100);
  const paragraphScores = segments.map((segment) => {
    const segmentWords = normalizedTokens(segment.text);
    const segmentCoverage = segmentWords.length > 0 ? coveredWordCount(segmentWords, transcriptCounts) / segmentWords.length : 0;
    const segmentKeywordScore = keywordCoverage(segment.keywords, transcriptCounts);
    const score = clamp(Math.round((segmentCoverage * 0.65 + segmentKeywordScore * 0.35) * 100), 0, 100);

    return { index: segment.index, score };
  });

  const baseResult: Omit<SessionResult, "advice"> = {
    id: uid(sessionType),
    userId,
    type: sessionType,
    date: new Date().toISOString(),
    score: fidelity,
    fidelity,
    readiness: readinessFromScore(fidelity),
    durationSec,
    missing: findMissingWords(originalPairs, transcriptCounts),
    missingKeywords: findMissingKeywords(allKeywords, transcriptCounts),
    additions: findAdditions(transcriptPairs, originalCounts),
    paragraphScores,
  };

  return {
    ...baseResult,
    advice: buildAdvice(baseResult, segments),
  };
}

function getWeakSegments(segments: Segment[], history: SessionResult[]): WeakSegment[] {
  const latestWithParagraphs = history.find((session) => session.paragraphScores.length > 0);
  const scoreMap = new Map(latestWithParagraphs?.paragraphScores.map((item) => [item.index, item.score]) ?? []);

  return segments
    .map((segment) => ({
      segment,
      score: scoreMap.get(segment.index) ?? (segment.keywords.length > 0 ? 78 : 86),
    }))
    .filter((item) => item.score < 82)
    .sort((a, b) => a.score - b.score);
}

function getTopKeywords(segments: Segment[], limit = 12) {
  const seen = new Set<string>();
  const keywords: Keyword[] = [];

  for (const keyword of segments.flatMap((segment) => segment.keywords).sort((a, b) => b.weight - a.weight)) {
    if (!seen.has(keyword.normalized)) {
      seen.add(keyword.normalized);
      keywords.push(keyword);
    }

    if (keywords.length >= limit) {
      break;
    }
  }

  return keywords;
}

function shouldMaskWord(word: string, index: number, level: MaskLevel) {
  const normalized = normalizeWord(word);
  let hash = index * 37 + normalized.length * 17;

  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash + normalized.charCodeAt(i) * (i + 11)) % 9973;
  }

  return hash % 100 < level;
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage<T>(key: string, value: T) {
  window.localStorage.setItem(key, JSON.stringify(value));
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatClock(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function excerpt(value: string, max = 170) {
  return value.length > max ? `${value.slice(0, max).trim()}...` : value;
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
};

function Button({ className, variant = "primary", ...props }: ButtonProps) {
  const variants: Record<ButtonVariant, string> = {
    primary: "bg-blue-700 text-white shadow-sm shadow-blue-900/20 hover:bg-blue-800",
    secondary: "border border-slate-300 bg-white text-slate-900 hover:border-blue-300 hover:text-blue-800",
    ghost: "text-slate-600 hover:bg-slate-100 hover:text-slate-950",
    danger: "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100",
  };

  return (
    <button
      className={cn(
        "inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold transition duration-200 disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}

function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("rounded-3xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-200/70", className)}>{children}</section>;
}

function SectionHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? <p className="text-xs font-bold uppercase tracking-[0.24em] text-blue-700">{eyebrow}</p> : null}
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950 md:text-4xl">{title}</h1>
        {description ? <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600 md:text-base">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

function KeywordBadge({ keyword }: { keyword: Keyword }) {
  const styles: Record<KeywordType, string> = {
    action: "border-blue-200 bg-blue-50 text-blue-800",
    metric: "border-slate-300 bg-slate-100 text-slate-900",
    skill: "border-cyan-200 bg-cyan-50 text-cyan-800",
    exam: "border-indigo-200 bg-indigo-50 text-indigo-800",
  };

  return <span className={cn("rounded-full border px-2.5 py-1 text-xs font-semibold", styles[keyword.type])}>{keyword.word}</span>;
}

function ProgressRing({ score, label }: { score: number; label: string }) {
  return (
    <div className="flex items-center gap-4">
      <div
        className="grid h-28 w-28 place-items-center rounded-full transition-all duration-700 ease-out"
        style={{ background: `conic-gradient(#1d4ed8 ${score * 3.6}deg, #dbe4ef 0deg)` }}
      >
        <div className="grid h-20 w-20 place-items-center rounded-full bg-white text-center shadow-inner">
          <span className="text-2xl font-bold text-slate-950">{score}</span>
          <span className="-mt-2 text-xs font-semibold text-slate-500">/100</span>
        </div>
      </div>
      <div>
        <p className="text-sm font-semibold text-slate-500">{label}</p>
        <p className="mt-1 text-lg font-bold text-slate-950">{readinessFromScore(score)}</p>
      </div>
    </div>
  );
}

function ReadinessBadge({ readiness }: { readiness: Readiness }) {
  const styles: Record<Readiness, string> = {
    Prêt: "border-emerald-200 bg-emerald-50 text-emerald-800",
    "Presque prêt": "border-amber-200 bg-amber-50 text-amber-800",
    "À retravailler": "border-red-200 bg-red-50 text-red-800",
  };

  return <span className={cn("inline-flex rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-[0.18em]", styles[readiness])}>{readiness}</span>;
}

function HighlightedText({ text, keywords }: { text: string; keywords: Keyword[] }) {
  const keywordSet = new Set(keywords.map((keyword) => keyword.normalized));

  return (
    <>
      {text.split(/(\s+)/).map((part, index) => {
        const normalized = normalizeWord(part);
        const isKeyword = keywordSet.has(normalized);

        if (/^\s+$/.test(part)) {
          return <span key={`${part}-${index}`}>{part}</span>;
        }

        return isKeyword ? (
          <mark key={`${part}-${index}`} className="rounded-md bg-blue-100 px-1 py-0.5 text-blue-950">
            {part}
          </mark>
        ) : (
          <span key={`${part}-${index}`}>{part}</span>
        );
      })}
    </>
  );
}

function EmptyTextState({ onImport }: { onImport: () => void }) {
  return (
    <Panel className="flex min-h-[360px] flex-col items-center justify-center text-center">
      <p className="text-xs font-bold uppercase tracking-[0.24em] text-blue-700">Texte requis</p>
      <h2 className="mt-3 text-2xl font-semibold text-slate-950">Importez votre présentation VAE</h2>
      <p className="mt-3 max-w-xl text-sm leading-6 text-slate-600">
        Les modes d'entrainement utilisent votre texte source pour créer les paragraphes, les mots clés et les scores.
      </p>
      <Button className="mt-6" onClick={onImport}>
        Ajouter mon texte
      </Button>
    </Panel>
  );
}

function AuthScreen({ onLogin }: { onLogin: (user: User) => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [passcode, setPasscode] = useState("");
  const canSubmit = name.trim().length > 1 && email.includes("@") && passcode.trim().length >= 4;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canSubmit) {
      return;
    }

    onLogin({
      id: uid("user"),
      name: name.trim(),
      email: email.trim().toLowerCase(),
      createdAt: new Date().toISOString(),
    });
  }

  return (
    <main className="min-h-screen overflow-hidden bg-slate-950 text-white">
      <div className="absolute inset-0 memo-grid opacity-40" />
      <div className="absolute left-1/2 top-0 h-[520px] w-[520px] -translate-x-1/2 rounded-full bg-blue-600/20 blur-3xl" />
      <div className="relative mx-auto grid min-h-screen max-w-6xl gap-10 px-6 py-10 lg:grid-cols-[1fr_420px] lg:items-center">
        <section className="max-w-3xl">
          <p className="text-sm font-bold uppercase tracking-[0.32em] text-blue-200">{APP_NAME}</p>
          <h1 className="mt-6 text-5xl font-semibold tracking-tight md:text-7xl">Votre oral VAE, mémorisé avec méthode.</h1>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-300">
            Une application SaaS professionnelle pour apprendre mot à mot, repérer les oublis et arriver devant le jury avec une préparation mesurable.
          </p>
          <div className="mt-10 h-2 max-w-md overflow-hidden rounded-full bg-white/10">
            <div className="h-full w-2/3 animate-[memo-progress_2.8s_ease-in-out_infinite] rounded-full bg-blue-300" />
          </div>
        </section>

        <form onSubmit={submit} className="rounded-[2rem] border border-white/10 bg-white p-6 text-slate-950 shadow-2xl shadow-blue-950/40">
          <p className="text-sm font-bold uppercase tracking-[0.22em] text-blue-700">Connexion simple</p>
          <h2 className="mt-3 text-2xl font-semibold">Accéder au tableau de bord</h2>
          <label className="mt-6 block text-sm font-semibold text-slate-700" htmlFor="name">
            Nom complet
          </label>
          <input
            id="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            placeholder="Claire Martin"
          />
          <label className="mt-4 block text-sm font-semibold text-slate-700" htmlFor="email">
            Email
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            placeholder="claire@email.fr"
          />
          <label className="mt-4 block text-sm font-semibold text-slate-700" htmlFor="passcode">
            Code d'accès local
          </label>
          <input
            id="passcode"
            type="password"
            value={passcode}
            onChange={(event) => setPasscode(event.target.value)}
            className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            placeholder="4 caractères minimum"
          />
          <Button className="mt-6 w-full" disabled={!canSubmit} type="submit">
            Ouvrir {APP_NAME}
          </Button>
          <p className="mt-4 text-xs leading-5 text-slate-500">
            Prototype fonctionnel avec persistance locale. L'architecture prévoit ensuite JWT, API et base SQL.
          </p>
        </form>
      </div>
    </main>
  );
}

const NAV_ITEMS: { mode: Mode; label: string; description: string }[] = [
  { mode: "dashboard", label: "Tableau de bord", description: "Vue d'ensemble" },
  { mode: "text", label: "Texte", description: "Import et segmentation" },
  { mode: "lecture", label: "Lecture active", description: "Rappel guidé" },
  { mode: "mask", label: "Texte masqué", description: "Récupération active" },
  { mode: "test", label: "Test oral", description: "Transcription et scoring" },
  { mode: "scores", label: "Scores", description: "Passages faibles" },
  { mode: "history", label: "Historique", description: "Progression" },
  { mode: "jury", label: "Simulation jury", description: "Chronomètre officiel" },
  { mode: "architecture", label: "Architecture", description: "Backend et base de données" },
];

function AppNavigation({ mode, onModeChange, user, onLogout }: { mode: Mode; onModeChange: (mode: Mode) => void; user: User; onLogout: () => void }) {
  return (
    <aside className="flex bg-slate-950 text-white lg:min-h-screen lg:w-72 lg:flex-col">
      <div className="flex w-full gap-3 overflow-x-auto px-4 py-4 lg:flex-col lg:overflow-visible lg:p-5">
        <div className="hidden lg:block">
          <p className="text-2xl font-bold tracking-tight">{APP_NAME}</p>
          <p className="mt-1 text-xs uppercase tracking-[0.22em] text-blue-200">Préparation VAE</p>
        </div>
        <nav className="flex gap-2 lg:mt-8 lg:flex-col">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.mode}
              onClick={() => onModeChange(item.mode)}
              title={item.description}
              className={cn(
                "whitespace-nowrap rounded-xl px-3 py-2 text-left text-sm font-semibold transition lg:px-4 lg:py-3",
                mode === item.mode ? "bg-white text-slate-950" : "text-slate-300 hover:bg-white/10 hover:text-white",
              )}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <div className="ml-auto hidden rounded-2xl border border-white/10 p-4 lg:mt-auto lg:block">
          <p className="text-sm font-semibold">{user.name}</p>
          <p className="mt-1 truncate text-xs text-slate-400">{user.email}</p>
          <Button className="mt-4 w-full" variant="ghost" onClick={onLogout}>
            Déconnexion
          </Button>
        </div>
      </div>
    </aside>
  );
}

function DashboardScreen({
  user,
  segments,
  history,
  weakSegments,
  onNavigate,
}: {
  user: User;
  segments: Segment[];
  history: SessionResult[];
  weakSegments: WeakSegment[];
  onNavigate: (mode: Mode) => void;
}) {
  const latest = history[0];
  const score = latest?.score ?? 0;
  const totalWords = segments.reduce((sum, segment) => sum + segment.wordCount, 0);
  const topWeak = weakSegments[0];

  return (
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-[2rem] bg-slate-950 px-6 py-8 text-white shadow-xl shadow-slate-200 md:px-10 md:py-12">
        <div className="absolute inset-0 memo-grid opacity-30" />
        <div className="absolute right-0 top-0 h-64 w-64 rounded-full bg-blue-500/20 blur-3xl" />
        <div className="relative max-w-4xl">
          <p className="text-sm font-bold uppercase tracking-[0.3em] text-blue-200">{APP_NAME}</p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">Bonjour {user.name.split(" ")[0]}, préparez un oral fidèle au mot près.</h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-slate-300">
            Le tableau de bord priorise les passages faibles, pondère les mots stratégiques et transforme chaque récitation en progression mesurable.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button onClick={() => onNavigate(segments.length > 0 ? "lecture" : "text")}>S'entrainer</Button>
            <Button variant="secondary" onClick={() => onNavigate(segments.length > 0 ? "test" : "text")}>
              Test complet
            </Button>
          </div>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <Panel>
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <ProgressRing score={score} label="Score global" />
            <div className="space-y-3 text-sm text-slate-600">
              <p>
                <span className="font-semibold text-slate-950">{segments.length}</span> blocs logiques détectés
              </p>
              <p>
                <span className="font-semibold text-slate-950">{totalWords}</span> mots dans le texte actif
              </p>
              <p>
                <span className="font-semibold text-slate-950">{history.length}</span> sessions enregistrées
              </p>
              {latest ? <ReadinessBadge readiness={latest.readiness} /> : <p className="font-semibold text-blue-700">Importez un texte pour commencer.</p>}
            </div>
          </div>
        </Panel>

        <Panel>
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-blue-700">Priorité active recall</p>
          {topWeak ? (
            <div className="mt-4">
              <h2 className="text-xl font-semibold text-slate-950">Paragraphe {topWeak.segment.index + 1}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">{excerpt(topWeak.segment.text, 210)}</p>
              <div className="mt-4 flex items-center justify-between gap-4">
                <span className="text-sm font-semibold text-red-700">Score précédent : {topWeak.score}/100</span>
                <Button variant="secondary" onClick={() => onNavigate("mask")}>
                  Renforcer
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-4">
              <h2 className="text-xl font-semibold text-slate-950">Aucun passage faible identifié</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">Lancez un test oral pour créer une recommandation priorisée.</p>
            </div>
          )}
        </Panel>
      </div>

      <Panel>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.2em] text-blue-700">Historique récent</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-950">Progression des dernières sessions</h2>
          </div>
          <Button variant="ghost" onClick={() => onNavigate("history")}>
            Voir l'historique
          </Button>
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          {history.slice(0, 3).map((session) => (
            <div key={session.id} className="rounded-2xl border border-slate-200 p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{session.type === "jury" ? "Simulation" : "Test oral"}</p>
              <p className="mt-3 text-3xl font-bold text-slate-950">{session.score}</p>
              <p className="mt-1 text-xs text-slate-500">{formatDate(session.date)}</p>
            </div>
          ))}
          {history.length === 0 ? <p className="text-sm text-slate-600">Aucune session pour le moment. Lancez un test complet pour initialiser le suivi.</p> : null}
        </div>
      </Panel>
    </div>
  );
}

function ImportTextScreen({
  text,
  segments,
  lastSavedAt,
  onTextChange,
  onNavigate,
}: {
  text: string;
  segments: Segment[];
  lastSavedAt: string;
  onTextChange: (value: string) => void;
  onNavigate: (mode: Mode) => void;
}) {
  const totalWords = countWords(text);
  const topKeywords = getTopKeywords(segments);

  function changeText(event: ChangeEvent<HTMLTextAreaElement>) {
    onTextChange(limitTextToWords(event.target.value));
  }

  return (
    <div className="space-y-8">
      <SectionHeader
        eyebrow="Import du texte"
        title="Collez et améliorez votre présentation orale"
        description="Le texte est sauvegardé automatiquement, limité à 3000 mots et découpé en blocs logiques pour faciliter la récupération active."
        action={
          <Button variant="secondary" onClick={() => onTextChange(SAMPLE_TEXT)}>
            Charger un exemple
          </Button>
        }
      />

      <Panel>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-slate-600">{totalWords} / {WORD_LIMIT} mots</p>
            <div className="mt-2 h-2 w-64 max-w-full overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-blue-700 transition-all duration-500" style={{ width: `${Math.min((totalWords / WORD_LIMIT) * 100, 100)}%` }} />
            </div>
          </div>
          <p className="text-sm font-semibold text-emerald-700">Sauvegarde automatique {lastSavedAt ? `: ${formatDate(lastSavedAt)}` : "active"}</p>
        </div>
        <textarea
          value={text}
          onChange={changeText}
          className="mt-5 min-h-[360px] w-full resize-y rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4 text-base leading-7 text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-100"
          placeholder="Collez ici votre texte de présentation VAE..."
        />
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <Button onClick={() => onNavigate("lecture")} disabled={segments.length === 0}>
            Commencer la lecture active
          </Button>
          <Button variant="secondary" onClick={() => onNavigate("mask")} disabled={segments.length === 0}>
            Passer au texte masqué
          </Button>
        </div>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <Panel>
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-blue-700">Mots stratégiques</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {topKeywords.map((keyword) => (
              <KeywordBadge key={`${keyword.normalized}-${keyword.paragraphIndex}`} keyword={keyword} />
            ))}
            {topKeywords.length === 0 ? <p className="text-sm text-slate-600">Les verbes d'action, chiffres et compétences apparaîtront ici.</p> : null}
          </div>
        </Panel>

        <Panel>
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-blue-700">Découpage intelligent</p>
          <div className="mt-4 space-y-4">
            {segments.map((segment) => (
              <div key={segment.id} className="border-b border-slate-100 pb-4 last:border-0 last:pb-0">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <h2 className="font-semibold text-slate-950">{segment.title}</h2>
                  <span className="text-xs font-semibold text-slate-500">{segment.wordCount} mots</span>
                </div>
                <p className="mt-2 text-sm leading-6 text-slate-600">{excerpt(segment.text, 220)}</p>
              </div>
            ))}
            {segments.length === 0 ? <p className="text-sm text-slate-600">Collez un texte pour générer les paragraphes et idées clés.</p> : null}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function ActiveReadingScreen({ segments, weakSegments, onImport }: { segments: Segment[]; weakSegments: WeakSegment[]; onImport: () => void }) {
  const [position, setPosition] = useState(0);
  const [voiceState, setVoiceState] = useState<"idle" | "speaking" | "unsupported">("idle");
  const readingOrder = useMemo(() => {
    const weakIndexes = weakSegments.map((item) => item.segment.index);
    const rest = segments.map((segment) => segment.index).filter((index) => !weakIndexes.includes(index));
    return [...weakIndexes, ...rest];
  }, [segments, weakSegments]);

  useEffect(() => {
    setPosition(0);
  }, [segments.length]);

  useEffect(() => {
    return () => {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  if (segments.length === 0) {
    return <EmptyTextState onImport={onImport} />;
  }

  const segmentIndex = readingOrder[position] ?? 0;
  const segment = segments.find((item) => item.index === segmentIndex) ?? segments[0];
  const progress = Math.round(((position + 1) / Math.max(readingOrder.length, 1)) * 100);

  function speak() {
    if (!("speechSynthesis" in window)) {
      setVoiceState("unsupported");
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(segment.text);
    utterance.lang = "fr-FR";
    utterance.onend = () => setVoiceState("idle");
    setVoiceState("speaking");
    window.speechSynthesis.speak(utterance);
  }

  function next() {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setVoiceState("idle");
    setPosition((current) => Math.min(current + 1, readingOrder.length - 1));
  }

  return (
    <div className="space-y-8">
      <SectionHeader
        eyebrow="Lecture active"
        title="Un paragraphe, une idée, une récitation"
        description="L'ordre met en avant les passages faibles afin de pratiquer plus souvent ce qui coûte le plus de points."
      />
      <Panel className="min-h-[500px]">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.2em] text-blue-700">Paragraphe {segment.index + 1}</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-950">{segment.title}</h2>
          </div>
          <span className="text-sm font-semibold text-slate-500">{position + 1} / {readingOrder.length}</span>
        </div>
        <div className="mt-6 h-2 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-blue-700 transition-all duration-700" style={{ width: `${progress}%` }} />
        </div>
        <article className="mt-8 text-xl leading-10 text-slate-900 md:text-2xl md:leading-[3rem]">
          <HighlightedText text={segment.text} keywords={segment.keywords} />
        </article>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Button onClick={next} disabled={position >= readingOrder.length - 1}>
            Suivant
          </Button>
          <Button variant="secondary" onClick={() => setPosition((current) => Math.max(current - 1, 0))} disabled={position === 0}>
            Précédent
          </Button>
          <Button variant="ghost" onClick={speak}>
            {voiceState === "speaking" ? "Lecture en cours" : "Lecture vocale"}
          </Button>
        </div>
        {voiceState === "unsupported" ? <p className="mt-4 text-sm font-semibold text-red-700">La lecture vocale n'est pas disponible dans ce navigateur.</p> : null}
      </Panel>
    </div>
  );
}

function MaskedText({ segment, level, reveal }: { segment: Segment; level: MaskLevel; reveal: boolean }) {
  const keywordSet = new Set(segment.keywords.map((keyword) => keyword.normalized));
  let wordIndex = 0;

  return (
    <p className="text-xl leading-10 text-slate-900 md:text-2xl md:leading-[3rem]">
      {segment.text.split(/(\s+)/).map((part, index) => {
        if (/^\s+$/.test(part)) {
          return <span key={`${part}-${index}`}>{part}</span>;
        }

        const currentIndex = wordIndex;
        wordIndex += 1;
        const normalized = normalizeWord(part);
        const masked = !reveal && shouldMaskWord(part, currentIndex, level);

        if (masked) {
          return (
            <span
              key={`${part}-${index}`}
              aria-label="mot masqué"
              className={cn(
                "mx-0.5 inline-block translate-y-1 rounded-md border-b-2",
                keywordSet.has(normalized) ? "border-blue-700 bg-blue-100" : "border-slate-400 bg-slate-200",
              )}
              style={{ minWidth: `${Math.min(Math.max(part.length, 3), 14)}ch`, height: "1.15em" }}
            />
          );
        }

        return keywordSet.has(normalized) ? (
          <span key={`${part}-${index}`} className="font-semibold text-blue-800">
            {part}
          </span>
        ) : (
          <span key={`${part}-${index}`}>{part}</span>
        );
      })}
    </p>
  );
}

function MaskedTextScreen({ segments, weakSegments, onImport }: { segments: Segment[]; weakSegments: WeakSegment[]; onImport: () => void }) {
  const [level, setLevel] = useState<MaskLevel>(30);
  const [position, setPosition] = useState(0);
  const [reveal, setReveal] = useState(false);
  const order = useMemo(() => {
    const weakIndexes = weakSegments.map((item) => item.segment.index);
    const rest = segments.map((segment) => segment.index).filter((index) => !weakIndexes.includes(index));
    return [...weakIndexes, ...rest];
  }, [segments, weakSegments]);

  if (segments.length === 0) {
    return <EmptyTextState onImport={onImport} />;
  }

  const segment = segments.find((item) => item.index === (order[position] ?? 0)) ?? segments[0];

  function move(offset: number) {
    setReveal(false);
    setPosition((current) => clamp(current + offset, 0, order.length - 1));
  }

  return (
    <div className="space-y-8">
      <SectionHeader
        eyebrow="Texte masqué progressif"
        title="Faites travailler la mémoire, pas la reconnaissance visuelle"
        description="Masquez 10 à 80 % des mots pour vous obliger à récupérer mentalement le texte avant de vérifier."
      />

      <Panel>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.2em] text-blue-700">Paragraphe {segment.index + 1}</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-950">{segment.title}</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {MASK_LEVELS.map((maskLevel) => (
              <button
                key={maskLevel}
                onClick={() => {
                  setLevel(maskLevel);
                  setReveal(false);
                }}
                className={cn(
                  "rounded-xl border px-4 py-2 text-sm font-bold transition",
                  level === maskLevel ? "border-blue-700 bg-blue-700 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-blue-300",
                )}
              >
                {maskLevel}%
              </button>
            ))}
          </div>
        </div>
        <div className="mt-8 rounded-3xl bg-slate-50 p-5 md:p-8">
          <MaskedText segment={segment} level={level} reveal={reveal} />
        </div>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Button onClick={() => setReveal((current) => !current)}>{reveal ? "Masquer à nouveau" : "Afficher la version complète"}</Button>
          <Button variant="secondary" onClick={() => move(1)} disabled={position >= order.length - 1}>
            Passage suivant
          </Button>
          <Button variant="ghost" onClick={() => move(-1)} disabled={position === 0}>
            Retour
          </Button>
        </div>
      </Panel>
    </div>
  );
}

function ResultSummary({ result, segments }: { result: SessionResult; segments: Segment[] }) {
  const weak = result.paragraphScores
    .filter((score) => score.score < 78)
    .sort((a, b) => a.score - b.score)
    .map((score) => ({ score, segment: segments.find((segment) => segment.index === score.index) }))
    .filter((item) => item.segment);

  return (
    <Panel className="space-y-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <ProgressRing score={result.score} label="Score de fidélité" />
        <ReadinessBadge readiness={result.readiness} />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl bg-slate-50 p-4">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500">Mots oubliés</p>
          <p className="mt-3 text-sm leading-6 text-slate-700">{result.missing.length > 0 ? result.missing.join(", ") : "Aucun oubli majeur détecté."}</p>
        </div>
        <div className="rounded-2xl bg-slate-50 p-4">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500">Mots clés manquants</p>
          <p className="mt-3 text-sm leading-6 text-slate-700">{result.missingKeywords.length > 0 ? result.missingKeywords.join(", ") : "Tous les mots clés majeurs sont présents."}</p>
        </div>
        <div className="rounded-2xl bg-slate-50 p-4">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500">Ajouts non nécessaires</p>
          <p className="mt-3 text-sm leading-6 text-slate-700">{result.additions.length > 0 ? result.additions.join(", ") : "Aucun ajout significatif."}</p>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-slate-950">Score par paragraphe</h3>
        <div className="mt-4 space-y-3">
          {result.paragraphScores.map((paragraph) => (
            <div key={paragraph.index}>
              <div className="flex items-center justify-between text-sm font-semibold text-slate-700">
                <span>Paragraphe {paragraph.index + 1}</span>
                <span>{paragraph.score}/100</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className={cn("h-full rounded-full transition-all duration-700", paragraph.score >= 80 ? "bg-emerald-500" : paragraph.score >= 65 ? "bg-amber-500" : "bg-red-500")} style={{ width: `${paragraph.score}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <h3 className="text-lg font-semibold text-slate-950">Passages faibles</h3>
          <div className="mt-3 space-y-3">
            {weak.map((item) => (
              <div key={item.score.index} className="rounded-2xl border border-red-100 bg-red-50 p-4">
                <p className="text-sm font-bold text-red-800">Paragraphe {item.score.index + 1} - {item.score.score}/100</p>
                <p className="mt-2 text-sm leading-6 text-red-950">{excerpt(item.segment?.text ?? "", 150)}</p>
              </div>
            ))}
            {weak.length === 0 ? <p className="text-sm text-slate-600">Aucun passage faible sous 78/100.</p> : null}
          </div>
        </div>
        <div>
          <h3 className="text-lg font-semibold text-slate-950">Conseils automatiques</h3>
          <div className="mt-3 space-y-2">
            {result.advice.map((advice) => (
              <p key={advice} className="rounded-2xl bg-blue-50 p-4 text-sm leading-6 text-blue-950">
                {advice}
              </p>
            ))}
          </div>
        </div>
      </div>
    </Panel>
  );
}

function OralTestScreen({
  text,
  segments,
  user,
  onSaveSession,
  onImport,
}: {
  text: string;
  segments: Segment[];
  user: User;
  onSaveSession: (session: SessionResult) => void;
  onImport: () => void;
}) {
  const [transcript, setTranscript] = useState("");
  const [liveTranscript, setLiveTranscript] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SessionResult | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const startedAtRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  if (segments.length === 0) {
    return <EmptyTextState onImport={onImport} />;
  }

  function startListening() {
    setError("");
    setResult(null);
    setTranscript("");
    setLiveTranscript("");

    const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;

    if (!Recognition) {
      setError("Reconnaissance vocale indisponible. Utilisez la zone de transcription manuelle ci-dessous.");
      startedAtRef.current = Date.now();
      return;
    }

    const recognition = new Recognition();
    recognition.lang = "fr-FR";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      let finalText = "";
      let interimText = "";

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const sentence = event.results[index][0].transcript;
        if (event.results[index].isFinal) {
          finalText += ` ${sentence}`;
        } else {
          interimText += ` ${sentence}`;
        }
      }

      if (finalText.trim()) {
        setTranscript((current) => `${current} ${finalText}`.trim());
      }
      setLiveTranscript(interimText.trim());
    };
    recognition.onend = () => setIsListening(false);
    recognition.onerror = (event) => setError(`Reconnaissance vocale interrompue${event.error ? ` : ${event.error}` : "."}`);

    try {
      recognition.start();
      recognitionRef.current = recognition;
      startedAtRef.current = Date.now();
      setIsListening(true);
    } catch {
      setError("Impossible de démarrer le micro. Vérifiez les autorisations du navigateur.");
    }
  }

  function stopListening() {
    recognitionRef.current?.stop();
    setIsListening(false);
  }

  function analyze() {
    const fullTranscript = `${transcript} ${liveTranscript}`.trim();

    if (!fullTranscript) {
      setError("Ajoutez une transcription avant de lancer l'analyse.");
      return;
    }

    stopListening();
    const durationSec = startedAtRef.current ? Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)) : 0;
    const session = analyzeTranscript({
      originalText: text,
      transcript: fullTranscript,
      segments,
      sessionType: "test",
      durationSec,
      userId: user.id,
    });
    setResult(session);
    onSaveSession(session);
  }

  return (
    <div className="space-y-8">
      <SectionHeader
        eyebrow="Test oral"
        title="Récitez, transcrivez, comparez"
        description="Le scoring combine fidélité mot à mot, ordre du discours et pondération des mots stratégiques."
      />

      <Panel>
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-2xl font-semibold text-slate-950">Démarrer un test complet</h2>
            <p className="mt-2 text-sm text-slate-600">Récitez votre texte à voix haute. Si le micro n'est pas disponible, collez votre transcription.</p>
          </div>
          <div className="flex gap-3">
            <Button onClick={startListening} disabled={isListening}>
              Démarrer test
            </Button>
            <Button variant="secondary" onClick={stopListening} disabled={!isListening}>
              Arrêter
            </Button>
          </div>
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_0.8fr]">
          <div>
            <label className="text-sm font-semibold text-slate-700" htmlFor="transcript">
              Transcription captée ou manuelle
            </label>
            <textarea
              id="transcript"
              value={transcript}
              onChange={(event) => setTranscript(event.target.value)}
              className="mt-2 min-h-[260px] w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 leading-7 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-100"
              placeholder="La transcription de votre récitation apparaîtra ici..."
            />
            {liveTranscript ? <p className="mt-3 rounded-2xl bg-blue-50 p-3 text-sm text-blue-900">En direct : {liveTranscript}</p> : null}
            {error ? <p className="mt-3 text-sm font-semibold text-red-700">{error}</p> : null}
          </div>
          <div className="rounded-3xl bg-slate-950 p-5 text-white">
            <div className={cn("mx-auto h-24 w-24 rounded-full border border-blue-300/40 bg-blue-400/10", isListening ? "animate-[memo-pulse_1.5s_ease-in-out_infinite]" : "")} />
            <p className="mt-6 text-center text-sm font-bold uppercase tracking-[0.22em] text-blue-200">{isListening ? "Micro en écoute" : "Test prêt"}</p>
            <p className="mt-4 text-center text-sm leading-6 text-slate-300">Parlez au rythme de l'examen. L'analyse sera enregistrée dans l'historique.</p>
            <Button className="mt-6 w-full" variant="secondary" onClick={analyze}>
              Analyser et enregistrer
            </Button>
          </div>
        </div>
      </Panel>

      {result ? <ResultSummary result={result} segments={segments} /> : null}
    </div>
  );
}

function PerformanceScreen({ history, segments, onNavigate }: { history: SessionResult[]; segments: Segment[]; onNavigate: (mode: Mode) => void }) {
  const latest = history[0];

  if (!latest) {
    return (
      <div className="space-y-8">
        <SectionHeader eyebrow="Performance" title="Aucun score pour le moment" description="Lancez un test oral pour générer le score global, les paragraphes faibles et les conseils automatiques." />
        <Button onClick={() => onNavigate("test")}>Lancer un test oral</Button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <SectionHeader
        eyebrow="Score de performance"
        title="Votre niveau de préparation actuel"
        description="Le score donne plus de poids aux chiffres, verbes d'action et compétences métier pour refléter les attentes d'un jury VAE."
        action={<Button onClick={() => onNavigate("jury")}>Simulation jury</Button>}
      />
      <ResultSummary result={latest} segments={segments} />
    </div>
  );
}

function HistoryChart({ history }: { history: SessionResult[] }) {
  const ordered = [...history].reverse();
  const width = 720;
  const height = 240;
  const padding = 28;
  const points = ordered.map((session, index) => {
    const x = ordered.length === 1 ? width / 2 : padding + (index * (width - padding * 2)) / (ordered.length - 1);
    const y = height - padding - (session.score / 100) * (height - padding * 2);
    return `${x},${y}`;
  });

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-64 w-full overflow-visible">
      {[0, 25, 50, 75, 100].map((value) => {
        const y = height - padding - (value / 100) * (height - padding * 2);
        return (
          <g key={value}>
            <line x1={padding} x2={width - padding} y1={y} y2={y} stroke="#e2e8f0" strokeDasharray="4 6" />
            <text x={0} y={y + 4} className="fill-slate-400 text-[11px] font-semibold">
              {value}
            </text>
          </g>
        );
      })}
      <polyline points={points.join(" ")} fill="none" stroke="#1d4ed8" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      {ordered.map((session, index) => {
        const [x, y] = points[index].split(",").map(Number);
        return <circle key={session.id} cx={x} cy={y} r="6" fill="#0f172a" stroke="#bfdbfe" strokeWidth="4" />;
      })}
    </svg>
  );
}

function HistoryScreen({ history }: { history: SessionResult[] }) {
  return (
    <div className="space-y-8">
      <SectionHeader eyebrow="Historique" title="Progression graphique des sessions" description="Chaque test oral et simulation jury enrichit le suivi de progression." />
      <Panel>
        {history.length > 0 ? <HistoryChart history={history} /> : <p className="text-sm text-slate-600">Aucune session enregistrée.</p>}
      </Panel>
      <Panel>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs uppercase tracking-[0.18em] text-slate-500">
              <tr>
                <th className="py-3">Date</th>
                <th className="py-3">Type</th>
                <th className="py-3">Score</th>
                <th className="py-3">Durée</th>
                <th className="py-3">Préparation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((session) => (
                <tr key={session.id}>
                  <td className="py-4 font-semibold text-slate-900">{formatDate(session.date)}</td>
                  <td className="py-4 text-slate-600">{session.type === "jury" ? "Simulation jury" : "Test oral"}</td>
                  <td className="py-4 font-bold text-slate-950">{session.score}/100</td>
                  <td className="py-4 text-slate-600">{formatClock(session.durationSec)}</td>
                  <td className="py-4"><ReadinessBadge readiness={session.readiness} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function JurySimulationScreen({
  text,
  segments,
  user,
  onSaveSession,
  onImport,
}: {
  text: string;
  segments: Segment[];
  user: User;
  onSaveSession: (session: SessionResult) => void;
  onImport: () => void;
}) {
  const [durationMinutes, setDurationMinutes] = useState(5);
  const [remaining, setRemaining] = useState(durationMinutes * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [result, setResult] = useState<SessionResult | null>(null);
  const [error, setError] = useState("");
  const transcriptRef = useRef(transcript);
  const remainingRef = useRef(remaining);

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  useEffect(() => {
    remainingRef.current = remaining;
  }, [remaining]);

  function finishSimulation() {
    setIsRunning(false);
    const finalTranscript = transcriptRef.current.trim();

    if (!finalTranscript) {
      setError("Ajoutez la transcription de votre simulation pour calculer le score final.");
      return;
    }

    const elapsed = Math.max(1, durationMinutes * 60 - remainingRef.current);
    const session = analyzeTranscript({
      originalText: text,
      transcript: finalTranscript,
      segments,
      sessionType: "jury",
      durationSec: elapsed,
      userId: user.id,
    });
    setResult(session);
    onSaveSession(session);
  }

  useEffect(() => {
    if (!isRunning) {
      return;
    }

    const interval = window.setInterval(() => {
      setRemaining((current) => {
        if (current <= 1) {
          window.clearInterval(interval);
          window.setTimeout(finishSimulation, 0);
          return 0;
        }

        return current - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [isRunning]);

  useEffect(() => {
    if (!isRunning && !result) {
      setRemaining(durationMinutes * 60);
    }
  }, [durationMinutes, isRunning, result]);

  if (segments.length === 0) {
    return <EmptyTextState onImport={onImport} />;
  }

  function start() {
    setResult(null);
    setError("");
    setRemaining(durationMinutes * 60);
    setIsRunning(true);
  }

  return (
    <div className="space-y-8">
      <SectionHeader
        eyebrow="Simulation jury"
        title="Répétez dans les conditions de l'examen"
        description="Chronomètre visible, signal d'écoute et score final de préparation : Prêt, Presque prêt ou À retravailler."
      />

      <Panel className="bg-slate-950 text-white">
        <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
          <div className="text-center lg:text-left">
            <p className="text-sm font-bold uppercase tracking-[0.28em] text-blue-200">Jury en écoute</p>
            <div className="mx-auto mt-6 grid h-44 w-44 place-items-center rounded-full border border-blue-300/30 bg-white/5 lg:mx-0">
              <div className={cn("grid h-32 w-32 place-items-center rounded-full bg-blue-500/15 text-4xl font-bold", isRunning ? "animate-[memo-pulse_1.4s_ease-in-out_infinite]" : "")}>
                {formatClock(remaining)}
              </div>
            </div>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row lg:flex-col">
              <select
                value={durationMinutes}
                onChange={(event) => setDurationMinutes(Number(event.target.value))}
                disabled={isRunning}
                className="rounded-xl border border-white/10 bg-white/10 px-4 py-3 text-sm font-semibold text-white outline-none"
              >
                {[5, 7, 10].map((minutes) => (
                  <option key={minutes} value={minutes} className="text-slate-950">
                    {minutes} minutes
                  </option>
                ))}
              </select>
              <Button onClick={start} disabled={isRunning}>
                Démarrer simulation
              </Button>
              <Button variant="secondary" onClick={finishSimulation} disabled={!isRunning && !transcript.trim()}>
                Terminer et calculer
              </Button>
            </div>
          </div>
          <div>
            <label className="text-sm font-semibold text-blue-100" htmlFor="jury-transcript">
              Transcription de la simulation
            </label>
            <textarea
              id="jury-transcript"
              value={transcript}
              onChange={(event) => setTranscript(event.target.value)}
              className="mt-2 min-h-[300px] w-full rounded-2xl border border-white/10 bg-white px-4 py-3 leading-7 text-slate-950 outline-none transition focus:border-blue-300 focus:ring-4 focus:ring-blue-400/20"
              placeholder="Collez ou saisissez la transcription obtenue pendant votre simulation..."
            />
            {error ? <p className="mt-3 text-sm font-semibold text-red-200">{error}</p> : null}
          </div>
        </div>
      </Panel>

      {result ? <ResultSummary result={result} segments={segments} /> : null}
    </div>
  );
}

function ArchitectureScreen() {
  return (
    <div className="space-y-8">
      <SectionHeader
        eyebrow="Architecture complète"
        title="Une base SaaS évolutive pour MémoVAE"
        description="Le prototype fonctionne côté frontend avec localStorage. La cible production sépare API, analyse de texte, stockage SQL et authentification."
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel>
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-blue-700">Frontend</p>
          <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-700">
            {COMPONENT_MAP.map((component) => (
              <li key={component} className="font-semibold text-slate-900">{component}</li>
            ))}
          </ul>
        </Panel>
        <Panel>
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-blue-700">Backend simple</p>
          <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-700">
            <li>API REST Node, NestJS ou Express.</li>
            <li>Jobs d'analyse pour segmentation, extraction de mots clés et recommandations.</li>
            <li>Stockage SQL, sauvegarde automatique et historique par utilisateur.</li>
            <li>Authentification email + mot de passe avec JWT et refresh token.</li>
          </ul>
        </Panel>
        <Panel>
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-blue-700">Logique métier</p>
          <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-700">
            <li>Récupération active via lecture, masquage et récitation.</li>
            <li>Passages faibles remontés en priorité dans les entrainements.</li>
            <li>Mots clés pondérés : chiffres, verbes d'action, compétences et vocabulaire VAE.</li>
            <li>Score global combinant couverture, ordre et poids stratégique.</li>
          </ul>
        </Panel>
      </div>

      <Panel>
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-blue-700">Contrat API</p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {API_ROUTES.map((route) => (
            <p key={route} className="rounded-2xl bg-slate-50 p-4 font-mono text-sm text-slate-700">
              {route}
            </p>
          ))}
        </div>
      </Panel>

      <Panel>
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-blue-700">Schéma de base de données</p>
        <pre className="mt-4 max-h-[520px] overflow-auto rounded-2xl bg-slate-950 p-5 text-xs leading-6 text-blue-50">{DB_SCHEMA}</pre>
      </Panel>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(() => readStorage<User | null>(STORAGE_KEYS.user, null));
  const [mode, setMode] = useState<Mode>("dashboard");
  const [text, setText] = useState(() => readStorage<string>(STORAGE_KEYS.text, ""));
  const [history, setHistory] = useState<SessionResult[]>(() => readStorage<SessionResult[]>(STORAGE_KEYS.history, []));
  const [lastSavedAt, setLastSavedAt] = useState(() => readStorage<string>(STORAGE_KEYS.savedAt, ""));
  const segments = useMemo(() => buildSegments(text), [text]);
  const weakSegments = useMemo(() => getWeakSegments(segments, history), [segments, history]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.user, user);
  }, [user]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      writeStorage(STORAGE_KEYS.text, text);
      const savedAt = new Date().toISOString();
      writeStorage(STORAGE_KEYS.savedAt, savedAt);
      setLastSavedAt(savedAt);
    }, 350);

    return () => window.clearTimeout(timeout);
  }, [text]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.history, history.slice(0, 40));
  }, [history]);

  function saveSession(session: SessionResult) {
    setHistory((current) => [session, ...current].slice(0, 40));
  }

  function changeText(value: string) {
    setText(limitTextToWords(value));
  }

  function logout() {
    setUser(null);
    setMode("dashboard");
  }

  if (!user) {
    return <AuthScreen onLogin={setUser} />;
  }

  const content = (() => {
    switch (mode) {
      case "dashboard":
        return <DashboardScreen user={user} segments={segments} history={history} weakSegments={weakSegments} onNavigate={setMode} />;
      case "text":
        return <ImportTextScreen text={text} segments={segments} lastSavedAt={lastSavedAt} onTextChange={changeText} onNavigate={setMode} />;
      case "lecture":
        return <ActiveReadingScreen segments={segments} weakSegments={weakSegments} onImport={() => setMode("text")} />;
      case "mask":
        return <MaskedTextScreen segments={segments} weakSegments={weakSegments} onImport={() => setMode("text")} />;
      case "test":
        return <OralTestScreen text={text} segments={segments} user={user} onSaveSession={saveSession} onImport={() => setMode("text")} />;
      case "scores":
        return <PerformanceScreen history={history} segments={segments} onNavigate={setMode} />;
      case "history":
        return <HistoryScreen history={history} />;
      case "jury":
        return <JurySimulationScreen text={text} segments={segments} user={user} onSaveSession={saveSession} onImport={() => setMode("text")} />;
      case "architecture":
        return <ArchitectureScreen />;
      default:
        return <DashboardScreen user={user} segments={segments} history={history} weakSegments={weakSegments} onNavigate={setMode} />;
    }
  })();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-950 lg:flex">
      <AppNavigation mode={mode} onModeChange={setMode} user={user} onLogout={logout} />
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-7xl">{content}</div>
      </main>
    </div>
  );
}