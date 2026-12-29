import type { DocumentBinding } from './ipc-schemas';

export interface Document {
  binding?: DocumentBinding;
  isConverted?: boolean;
  id: string;
  name: string;
  content: string;
  filePath: string | null;
  dirty?: boolean; // Track if document has unsaved changes
  lastSavedContent?: string; // Track last saved content to detect changes
  wordCountGoal?: number;
}

export interface DraggableDocument extends Document {
  dragId: string;
}
