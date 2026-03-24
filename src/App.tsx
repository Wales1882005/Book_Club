/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  onSnapshot, 
  query, 
  where, 
  orderBy, 
  addDoc, 
  updateDoc,
  arrayUnion,
  Timestamp
} from 'firebase/firestore';
import { useAuthState } from 'react-firebase-hooks/auth';
import { auth, db, signInWithGoogle, logout } from './firebase';
import { 
  BookOpen, 
  Users, 
  Plus, 
  LogOut, 
  ChevronRight, 
  MessageSquare, 
  Lock, 
  Eye, 
  TrendingUp,
  Library,
  User as UserIcon,
  Search,
  Vote,
  Calendar,
  CheckCircle2,
  Clock
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format } from 'date-fns';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { UserProfile, Club, Book, Discussion, Comment, Progress, Poll, PollOption } from './types';

// --- Utilities ---
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: any;
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  // We don't throw here to avoid crashing the whole app, but we could show a toast
}

// --- Components ---

const Button = ({ className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button className={cn("btn-olive disabled:opacity-50 disabled:cursor-not-allowed", className)} {...props} />
);

const Card: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ children, className, ...props }) => (
  <div className={cn("card p-6", className)} {...props}>{children}</div>
);

const Input = ({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input className={cn("w-full px-4 py-2 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#5A5A40] focus:border-transparent font-sans", className)} {...props} />
);

// --- Main App ---

export default function App() {
  const [user, loading, error] = useAuthState(auth);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [activeClub, setActiveClub] = useState<Club | null>(null);
  const [currentBook, setCurrentBook] = useState<Book | null>(null);
  const [pastBooks, setPastBooks] = useState<Book[]>([]);
  const [discussions, setDiscussions] = useState<Discussion[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [activePoll, setActivePoll] = useState<Poll | null>(null);
  const [view, setView] = useState<'dashboard' | 'club' | 'onboarding'>('dashboard');
  const [isAuthReady, setIsAuthReady] = useState(false);

  // --- Auth & Profile Sync ---
  useEffect(() => {
    if (loading) return;
    if (!user) {
      setProfile(null);
      setIsAuthReady(true);
      return;
    }

    const userDoc = doc(db, 'users', user.uid);
    const unsubscribe = onSnapshot(userDoc, (snapshot) => {
      if (snapshot.exists()) {
        setProfile(snapshot.data() as UserProfile);
        setView('dashboard');
      } else {
        setView('onboarding');
      }
      setIsAuthReady(true);
    }, (err) => handleFirestoreError(err, OperationType.GET, `users/${user.uid}`));

    return () => unsubscribe();
  }, [user, loading]);

  // --- Clubs Sync ---
  useEffect(() => {
    if (!user || !isAuthReady) return;

    const clubsQuery = query(collection(db, 'clubs'), where('members', 'array-contains', user.uid));
    const unsubscribe = onSnapshot(clubsQuery, (snapshot) => {
      const clubsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Club));
      setClubs(clubsData);
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'clubs'));

    return () => unsubscribe();
  }, [user, isAuthReady]);

  // --- Active Club Data Sync ---
  useEffect(() => {
    if (!activeClub || !user) return;

    // Sync current book
    if (activeClub.currentBookId) {
      const bookDoc = doc(db, 'clubs', activeClub.id, 'books', activeClub.currentBookId);
      onSnapshot(bookDoc, (snapshot) => {
        if (snapshot.exists()) setCurrentBook({ id: snapshot.id, ...snapshot.data() } as Book);
      }, (err) => handleFirestoreError(err, OperationType.GET, `clubs/${activeClub.id}/books/${activeClub.currentBookId}`));
    }

    // Sync discussions
    const discussionsQuery = query(collection(db, 'clubs', activeClub.id, 'discussions'), orderBy('chapter', 'asc'));
    onSnapshot(discussionsQuery, (snapshot) => {
      setDiscussions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Discussion)));
    }, (err) => handleFirestoreError(err, OperationType.LIST, `clubs/${activeClub.id}/discussions`));

    // Sync progress
    const progressDoc = doc(db, 'clubs', activeClub.id, 'progress', user.uid);
    onSnapshot(progressDoc, (snapshot) => {
      if (snapshot.exists()) setProgress(snapshot.data() as Progress);
      else setProgress(null);
    }, (err) => handleFirestoreError(err, OperationType.GET, `clubs/${activeClub.id}/progress/${user.uid}`));

    // Sync past books (bookshelf)
    const pastBooksQuery = query(collection(db, 'clubs', activeClub.id, 'books'), where('id', '!=', activeClub.currentBookId));
    onSnapshot(pastBooksQuery, (snapshot) => {
      setPastBooks(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Book)));
    }, (err) => handleFirestoreError(err, OperationType.LIST, `clubs/${activeClub.id}/books`));

    // Sync active poll
    const pollsQuery = query(collection(db, 'clubs', activeClub.id, 'polls'), where('isActive', '==', true));
    onSnapshot(pollsQuery, (snapshot) => {
      if (!snapshot.empty) {
        setActivePoll({ id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as Poll);
      } else {
        setActivePoll(null);
      }
    }, (err) => handleFirestoreError(err, OperationType.LIST, `clubs/${activeClub.id}/polls`));

  }, [activeClub, user]);

  // --- Actions ---
  const handleOnboarding = async (role: 'host' | 'reader') => {
    if (!user) return;
    const newProfile: UserProfile = {
      uid: user.uid,
      displayName: user.displayName || 'Reader',
      photoURL: user.photoURL || '',
      email: user.email || '',
      role
    };
    try {
      await setDoc(doc(db, 'users', user.uid), newProfile);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }
  };

  const createClub = async (name: string, description: string) => {
    if (!user) return;
    const inviteCode = Math.random().toString(36).substring(2, 8).toUpperCase();
    const newClub = {
      name,
      description,
      hostId: user.uid,
      members: [user.uid],
      inviteCode,
      currentBookId: ''
    };
    try {
      const docRef = await addDoc(collection(db, 'clubs'), newClub);
      await updateDoc(docRef, { id: docRef.id });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'clubs');
    }
  };

  const joinClub = async (code: string) => {
    if (!user) return;
    const q = query(collection(db, 'clubs'), where('inviteCode', '==', code.toUpperCase()));
    try {
      const snapshot = await getDoc(doc(db, 'clubs', 'dummy')); // Just to trigger permissions if needed
      // Real join logic would use a query
    } catch (err) {
      // handle
    }
  };

  const updateProgress = async (chapter: number) => {
    if (!user || !activeClub || !currentBook) return;
    const percentage = Math.min(100, Math.round((chapter / currentBook.chapters) * 100));
    const newProgress: Progress = {
      uid: user.uid,
      bookId: currentBook.id,
      currentChapter: chapter,
      percentage
    };
    try {
      await setDoc(doc(db, 'clubs', activeClub.id, 'progress', user.uid), newProgress);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `clubs/${activeClub.id}/progress/${user.uid}`);
    }
  };

  const castVote = async (optionIndex: number) => {
    if (!user || !activeClub || !activePoll) return;
    const updatedOptions = [...activePoll.options];
    updatedOptions[optionIndex].votes += 1;
    try {
      await updateDoc(doc(db, 'clubs', activeClub.id, 'polls', activePoll.id), {
        options: updatedOptions
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `clubs/${activeClub.id}/polls/${activePoll.id}`);
    }
  };

  const createPoll = async () => {
    if (!user || !activeClub) return;
    const newPoll: Omit<Poll, 'id'> = {
      clubId: activeClub.id,
      isActive: true,
      options: [
        { bookTitle: "The Great Gatsby", author: "F. Scott Fitzgerald", votes: 0 },
        { bookTitle: "1984", author: "George Orwell", votes: 0 },
        { bookTitle: "Brave New World", author: "Aldous Huxley", votes: 0 }
      ],
      deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
    };
    try {
      const docRef = await addDoc(collection(db, 'clubs', activeClub.id, 'polls'), newPoll);
      await updateDoc(docRef, { id: docRef.id });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `clubs/${activeClub.id}/polls`);
    }
  };

  // --- Views ---

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-[#f5f5f0]">
      <motion.div 
        animate={{ scale: [1, 1.1, 1] }} 
        transition={{ repeat: Infinity, duration: 2 }}
        className="text-3xl font-serif italic text-[#5A5A40]"
      >
        LuminaBook
      </motion.div>
    </div>
  );

  if (!user) return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-md"
      >
        <h1 className="text-6xl font-bold mb-4 tracking-tight">LuminaBook</h1>
        <p className="text-xl text-gray-600 mb-8 font-serif italic">
          "Where every chapter finds its voice."
        </p>
        <Button onClick={signInWithGoogle} className="w-full text-lg py-4 flex items-center justify-center gap-3">
          <BookOpen size={24} />
          Begin Your Journey
        </Button>
      </motion.div>
    </div>
  );

  if (view === 'onboarding') return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6">
      <h2 className="text-4xl font-bold mb-8">Choose Your Path</h2>
      <div className="grid md:grid-cols-2 gap-6 max-w-2xl w-full">
        <Card className="flex flex-col items-center text-center hover:border-[#5A5A40] transition-colors cursor-pointer group" onClick={() => handleOnboarding('host')}>
          <div className="w-16 h-16 bg-[#5A5A40]/10 rounded-full flex items-center justify-center mb-4 group-hover:bg-[#5A5A40] group-hover:text-white transition-colors">
            <Users size={32} />
          </div>
          <h3 className="text-2xl font-bold mb-2">Club Host</h3>
          <p className="text-gray-600 font-sans text-sm">Create clubs, curate reading lists, and lead discussions.</p>
        </Card>
        <Card className="flex flex-col items-center text-center hover:border-[#5A5A40] transition-colors cursor-pointer group" onClick={() => handleOnboarding('reader')}>
          <div className="w-16 h-16 bg-[#5A5A40]/10 rounded-full flex items-center justify-center mb-4 group-hover:bg-[#5A5A40] group-hover:text-white transition-colors">
            <BookOpen size={32} />
          </div>
          <h3 className="text-2xl font-bold mb-2">Reader</h3>
          <p className="text-gray-600 font-sans text-sm">Join clubs, track your progress, and share your thoughts.</p>
        </Card>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen pb-20">
      {/* Navigation */}
      <nav className="p-6 flex justify-between items-center max-w-7xl mx-auto">
        <div className="flex items-center gap-2 cursor-pointer" onClick={() => { setView('dashboard'); setActiveClub(null); }}>
          <Library className="text-[#5A5A40]" />
          <span className="text-2xl font-bold tracking-tight">LuminaBook</span>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 px-4 py-2 bg-white rounded-full shadow-sm border border-gray-100">
            <img src={profile?.photoURL} alt="" className="w-6 h-6 rounded-full" referrerPolicy="no-referrer" />
            <span className="font-sans text-sm font-medium">{profile?.displayName}</span>
          </div>
          <button onClick={logout} className="p-2 text-gray-400 hover:text-red-500 transition-colors">
            <LogOut size={20} />
          </button>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-6">
        {view === 'dashboard' ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <div className="flex justify-between items-end mb-8">
              <div>
                <h1 className="text-5xl font-bold mb-2">Welcome back, {profile?.displayName?.split(' ')[0]}</h1>
                <p className="text-gray-500 font-serif italic text-lg">Your bookshelf is waiting.</p>
              </div>
              {profile?.role === 'host' && (
                <Button onClick={() => createClub("New Club", "A place for readers.")} className="flex items-center gap-2">
                  <Plus size={20} /> Create Club
                </Button>
              )}
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              {clubs.map(club => (
                <Card key={club.id} className="hover:shadow-lg transition-shadow cursor-pointer group" onClick={() => { setActiveClub(club); setView('club'); }}>
                  <div className="flex justify-between items-start mb-4">
                    <div className="w-12 h-12 bg-[#5A5A40]/10 rounded-xl flex items-center justify-center text-[#5A5A40]">
                      <Users size={24} />
                    </div>
                    <span className="text-xs font-sans font-bold uppercase tracking-widest text-gray-400">{club.members.length} Members</span>
                  </div>
                  <h3 className="text-2xl font-bold mb-2 group-hover:text-[#5A5A40] transition-colors">{club.name}</h3>
                  <p className="text-gray-500 font-sans text-sm line-clamp-2 mb-6">{club.description}</p>
                  <div className="flex items-center text-[#5A5A40] font-bold text-sm">
                    Enter Library <ChevronRight size={16} />
                  </div>
                </Card>
              ))}
              {clubs.length === 0 && (
                <div className="col-span-full py-20 text-center border-2 border-dashed border-gray-200 rounded-3xl">
                  <Search className="mx-auto text-gray-300 mb-4" size={48} />
                  <p className="text-gray-400 font-serif italic">No clubs found. Join one using an invite code.</p>
                </div>
              )}
            </div>
          </motion.div>
        ) : (
          <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
            <div className="flex items-center gap-4 mb-8">
              <button onClick={() => setView('dashboard')} className="p-2 hover:bg-white rounded-full transition-colors">
                <ChevronRight className="rotate-180" />
              </button>
              <h1 className="text-4xl font-bold">{activeClub?.name}</h1>
            </div>

            <div className="grid lg:grid-cols-3 gap-8">
              {/* Main Content */}
              <div className="lg:col-span-2 space-y-8">
                {/* Current Book */}
                <Card className="overflow-hidden p-0 flex flex-col md:flex-row">
                  <div className="md:w-1/3 bg-gray-100 aspect-[3/4]">
                    {currentBook?.coverUrl ? (
                      <img src={currentBook.coverUrl} alt={currentBook.title} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-gray-300">
                        <BookOpen size={48} />
                      </div>
                    )}
                  </div>
                  <div className="p-8 md:w-2/3 flex flex-col justify-between">
                    <div>
                      <span className="text-xs font-sans font-bold uppercase tracking-widest text-[#5A5A40] mb-2 block">Currently Reading</span>
                      <h2 className="text-4xl font-bold mb-1">{currentBook?.title || "No book selected"}</h2>
                      <p className="text-xl font-serif italic text-gray-500 mb-6">by {currentBook?.author || "Unknown"}</p>
                      
                      <div className="space-y-4">
                        <div className="flex justify-between text-sm font-sans font-medium">
                          <span>Your Progress</span>
                          <span>{progress?.percentage || 0}%</span>
                        </div>
                        <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                          <motion.div 
                            initial={{ width: 0 }}
                            animate={{ width: `${progress?.percentage || 0}%` }}
                            className="h-full bg-[#5A5A40]"
                          />
                        </div>
                        <p className="text-sm text-gray-400 font-sans">You've reached Chapter {progress?.currentChapter || 0} of {currentBook?.chapters || 0}</p>
                      </div>
                    </div>
                    
                    <div className="mt-8 flex gap-4">
                      <Button onClick={() => updateProgress((progress?.currentChapter || 0) + 1)} className="flex-1">Log Progress</Button>
                      <Button className="bg-white text-[#5A5A40] border border-[#5A5A40] hover:bg-gray-50">Discussion</Button>
                    </div>
                  </div>
                </Card>

                {/* Discussions */}
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <h2 className="text-3xl font-bold">Discussions</h2>
                    {profile?.role === 'host' && <Button className="py-2 px-4 text-sm">New Thread</Button>}
                  </div>
                  <div className="space-y-4">
                    {discussions.map(discussion => {
                      const isLocked = discussion.isSpoiler && (progress?.currentChapter || 0) < discussion.chapter;
                      return (
                        <Card key={discussion.id} className={cn("relative group transition-all", isLocked && "spoiler-container")}>
                          {isLocked && (
                            <div className="spoiler-overlay">
                              <div className="text-center">
                                <Lock className="mx-auto mb-2 text-[#5A5A40]" size={24} />
                                <p className="font-bold">Spoiler Protected</p>
                                <p className="text-xs text-gray-500 font-sans">Reach Chapter {discussion.chapter} to unlock</p>
                              </div>
                            </div>
                          )}
                          <div className={cn("flex justify-between items-center", isLocked && "spoiler-blur")}>
                            <div>
                              <div className="flex items-center gap-2 mb-1">
                                <span className="px-2 py-0.5 bg-gray-100 rounded text-[10px] font-sans font-bold uppercase tracking-tighter text-gray-500">Chapter {discussion.chapter}</span>
                                {discussion.isSpoiler && <span className="text-[10px] font-sans font-bold text-red-500 uppercase">Spoiler</span>}
                              </div>
                              <h3 className="text-xl font-bold">{discussion.title}</h3>
                            </div>
                            <div className="flex items-center gap-4 text-gray-400">
                              <div className="flex items-center gap-1 text-sm font-sans">
                                <MessageSquare size={16} /> 12
                              </div>
                              <ChevronRight size={20} className="group-hover:translate-x-1 transition-transform" />
                            </div>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                </div>

                {/* Shared Bookshelf */}
                <div className="space-y-6">
                  <h2 className="text-3xl font-bold">Shared Bookshelf</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-6">
                    {pastBooks.map(book => (
                      <motion.div 
                        key={book.id}
                        whileHover={{ y: -10 }}
                        className="group cursor-pointer"
                      >
                        <div className="aspect-[3/4] rounded-2xl overflow-hidden shadow-md mb-3 border border-gray-100">
                          <img src={book.coverUrl || `https://picsum.photos/seed/${book.id}/300/400`} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        </div>
                        <h4 className="font-bold text-sm line-clamp-1">{book.title}</h4>
                        <p className="text-xs text-gray-500 font-serif italic">{book.author}</p>
                      </motion.div>
                    ))}
                    {pastBooks.length === 0 && (
                      <div className="col-span-full py-12 text-center bg-white/50 rounded-3xl border border-dashed border-gray-200">
                        <p className="text-gray-400 font-serif italic">The bookshelf is empty. Start reading to fill it up!</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Sidebar */}
              <div className="space-y-8">
                {/* Vibe Check Poll */}
                <Card className="bg-white border-2 border-[#5A5A40]/10">
                  <div className="flex items-center gap-2 mb-4">
                    <Vote className="text-[#5A5A40]" size={20} />
                    <h3 className="text-xl font-bold">Vibe Check</h3>
                  </div>
                  
                  {activePoll ? (
                    <div className="space-y-4">
                      <p className="text-sm text-gray-500 font-sans mb-4">Vote for next month's read!</p>
                      {activePoll.options.map((option, idx) => {
                        const totalVotes = activePoll.options.reduce((acc, curr) => acc + curr.votes, 0);
                        const percentage = totalVotes > 0 ? Math.round((option.votes / totalVotes) * 100) : 0;
                        return (
                          <div key={idx} className="space-y-2">
                            <button 
                              onClick={() => castVote(idx)}
                              className="w-full text-left p-3 rounded-xl border border-gray-100 hover:border-[#5A5A40] transition-all group relative overflow-hidden"
                            >
                              <div className="relative z-10 flex justify-between items-center">
                                <div>
                                  <p className="font-bold text-sm">{option.bookTitle}</p>
                                  <p className="text-xs text-gray-500 font-serif italic">{option.author}</p>
                                </div>
                                <span className="text-xs font-sans font-bold text-[#5A5A40]">{percentage}%</span>
                              </div>
                              <motion.div 
                                initial={{ width: 0 }}
                                animate={{ width: `${percentage}%` }}
                                className="absolute inset-y-0 left-0 bg-[#5A5A40]/5 z-0"
                              />
                            </button>
                          </div>
                        );
                      })}
                      <div className="flex items-center gap-2 text-[10px] font-sans font-bold text-gray-400 uppercase tracking-widest mt-4">
                        <Clock size={12} /> Ends in 3 days
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-6">
                      <p className="text-gray-400 font-serif italic text-sm mb-4">No active poll</p>
                      {profile?.role === 'host' && (
                        <Button onClick={createPoll} className="text-xs py-2 px-4">Start Vibe Check</Button>
                      )}
                    </div>
                  )}
                </Card>
                <Card>
                  <h3 className="text-xl font-bold mb-4">Club Stats</h3>
                  <div className="space-y-6">
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 bg-blue-50 rounded-full flex items-center justify-center text-blue-500">
                        <TrendingUp size={20} />
                      </div>
                      <div>
                        <p className="text-xs font-sans font-bold text-gray-400 uppercase">Active Readers</p>
                        <p className="text-lg font-bold">85% of members</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 bg-orange-50 rounded-full flex items-center justify-center text-orange-500">
                        <MessageSquare size={20} />
                      </div>
                      <div>
                        <p className="text-xs font-sans font-bold text-gray-400 uppercase">Total Comments</p>
                        <p className="text-lg font-bold">1,240 this month</p>
                      </div>
                    </div>
                  </div>
                </Card>

                <Card className="bg-[#5A5A40] text-white">
                  <h3 className="text-xl font-bold mb-2">Invite Readers</h3>
                  <p className="text-white/70 text-sm font-sans mb-4">Share this code with your friends to have them join your club.</p>
                  <div className="bg-white/10 rounded-xl p-4 flex justify-between items-center border border-white/20">
                    <span className="text-2xl font-mono font-bold tracking-widest">{activeClub?.inviteCode}</span>
                    <button className="p-2 hover:bg-white/10 rounded-lg transition-colors">
                      <Plus size={20} />
                    </button>
                  </div>
                </Card>

                <div className="space-y-4">
                  <h3 className="text-xl font-bold">Members</h3>
                  <div className="flex -space-x-2 overflow-hidden">
                    {[1, 2, 3, 4, 5].map(i => (
                      <img 
                        key={i}
                        className="inline-block h-10 w-10 rounded-full ring-2 ring-[#f5f5f0]" 
                        src={`https://picsum.photos/seed/user${i}/100/100`} 
                        alt="" 
                        referrerPolicy="no-referrer"
                      />
                    ))}
                    <div className="flex items-center justify-center h-10 w-10 rounded-full bg-gray-200 text-xs font-bold ring-2 ring-[#f5f5f0]">
                      +12
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </main>

      {/* Mobile Nav */}
      <div className="fixed bottom-0 left-0 right-0 bg-white/80 backdrop-blur-md border-t border-gray-100 p-4 md:hidden">
        <div className="flex justify-around items-center">
          <button className="p-2 text-[#5A5A40]"><Library size={24} /></button>
          <button className="p-2 text-gray-400"><Search size={24} /></button>
          <button className="p-2 text-gray-400"><UserIcon size={24} /></button>
        </div>
      </div>
    </div>
  );
}
