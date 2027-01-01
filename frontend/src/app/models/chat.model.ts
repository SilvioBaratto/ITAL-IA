export interface ImageItem {
  url: string;
  alt: string;
}

export interface LinkItem {
  text: string;
  url: string;
}

export interface MapLink {
  place_name: string;
  address: string;
  maps_url: string;
}

export interface TableData {
  title: string;
  headers: string[];
  rows: string[][];
}

export interface SourceCitation {
  title: string;
  url: string;
}

/** The API refuses a whole request whose question is longer than this. */
export const QUESTION_MAX_LENGTH = 2000;

/** The categories an answer may give to what it names. */
export const CHAT_ITEM_CATEGORIES = [
  'RESTAURANT',
  'MUSEUM',
  'EVENT',
  'WINE',
  'EXPERIENCE',
  'PLACE',
] as const;

export type ChatItemCategory = (typeof CHAT_ITEM_CATEGORIES)[number];

export interface ItemCategoryEntry {
  name: string;
  category: ChatItemCategory;
}

export interface RichContent {
  images: ImageItem[];
  links: LinkItem[];
  map_links: MapLink[];
  tables: TableData[];
  sources: SourceCitation[];
  item_categories: ItemCategoryEntry[];
}

export interface RichChatResponse {
  text: string;
  images: ImageItem[];
  links: LinkItem[];
  map_links: MapLink[];
  tables: TableData[];
  sources: SourceCitation[];
  item_categories: ItemCategoryEntry[];
}

export interface StreamChunk {
  type: 'partial' | 'complete' | 'error';
  data: Partial<RichChatResponse>;
  done: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  richContent?: RichContent;
  isStreaming?: boolean;
  /** Set when the answer could not be completed: what the user is told about it. */
  failure?: string;
  suggestions?: string[];
}

export interface UserLocation {
  latitude: number;
  longitude: number;
  accuracy: number;
}

export interface ChatRequest {
  user_question: string;
  conversation_history: { messages: string[] };
  region?: string;
  user_location?: UserLocation;
  comune_name?: string;
}
