export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL: string;
  email: string;
  role: 'host' | 'reader';
}

export interface Club {
  id: string;
  name: string;
  description: string;
  hostId: string;
  currentBookId: string;
  members: string[];
  inviteCode: string;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  coverUrl: string;
  chapters: number;
  clubId: string;
}

export interface Discussion {
  id: string;
  bookId: string;
  clubId: string;
  chapter: number;
  title: string;
  isSpoiler: boolean;
}

export interface Comment {
  id: string;
  discussionId: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt: string;
}

export interface Progress {
  uid: string;
  bookId: string;
  currentChapter: number;
  percentage: number;
}

export interface PollOption {
  bookTitle: string;
  author: string;
  votes: number;
}

export interface Poll {
  id: string;
  clubId: string;
  options: PollOption[];
  isActive: boolean;
  deadline?: string;
}
