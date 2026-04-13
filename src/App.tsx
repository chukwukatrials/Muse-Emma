/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Book, Search, Sparkles, X, ChevronRight, BookOpen, Layers, History, Wand2, LogIn, LogOut, User as UserIcon, Users, Hash, Wallet, ChevronDown, Trash2, RotateCcw, Loader2, Moon, Sun, Download } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { analyzeBooks, synthesizeStory, generateMasterpiece, synthesizeCharacters } from './services/gemini';
import { cn } from './lib/utils';
import { useFirebase } from './FirebaseProvider';
import { collection, addDoc, query, where, getDocs, orderBy, limit, serverTimestamp, Timestamp, doc, updateDoc } from 'firebase/firestore';
import { db } from './firebase';
import { ethers } from 'ethers';

const NARRATIVE_STRUCTURES = [
  "Hero's Journey",
  "Save the Cat",
  "Fichtean Curve",
  "Kishōtenketsu",
  "In Media Res",
  "Seven-Point Story Structure",
  "Freytag's Pyramid",
  "Three-Act Structure",
  "The Virgin's Promise",
  "The Heroine's Journey"
];

const GENRES = [
  "Fantasy",
  "Science Fiction",
  "Mystery",
  "Romance",
  "Thriller",
  "Horror",
  "Historical Fiction",
  "Literary Fiction",
  "Contemporary",
  "Gothic",
  "Noir",
  "Cyberpunk",
  "Steampunk",
  "Magical Realism"
];

declare global {
  interface Window {
    ethereum?: any;
  }
}

type View = 'input' | 'analysis' | 'masterpiece' | 'history' | 'sandbox';
type InputMode = 'books' | 'synthesis' | 'characters';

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
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null, auth: any) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map((provider: any) => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export default function App() {
  const { user, loading, login, logout } = useFirebase();
  const [inputMode, setInputMode] = useState<InputMode>('books');
  const [books, setBooks] = useState<string[]>(['']);
  
  // Synthesis state
  const [frameMechanic, setFrameMechanic] = useState('');
  const [worldSystem, setWorldSystem] = useState('');
  const [plotInput, setPlotInput] = useState('');
  const [userThemes, setUserThemes] = useState('');
  const [selectedStructure, setSelectedStructure] = useState('');
  const [selectedGenre, setSelectedGenre] = useState('');

  // Character Synthesis state
  const [char1, setChar1] = useState('');
  const [char2, setChar2] = useState('');
  const [charReferenceBooks, setCharReferenceBooks] = useState('');

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<string | null>(null);
  const [masterpieceResult, setMasterpieceResult] = useState<string | null>(null);
  const [storyHash, setStoryHash] = useState<string | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [isConnectingWallet, setIsConnectingWallet] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('darkMode') === 'true' || 
             (!localStorage.getItem('darkMode') && window.matchMedia('(prefers-color-scheme: dark)').matches);
    }
    return false;
  });
  const [currentView, setCurrentView] = useState<View>('input');

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('darkMode', darkMode.toString());
  }, [darkMode]);
  
  // History state
  const [history, setHistory] = useState<any[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [currentHistoryId, setCurrentHistoryId] = useState<string | null>(null);

  // Sandbox state
  const [storyContext, setStoryContext] = useState({ characters: '', plotPoints: '', themes: '' });
  const [chatHistory, setChatHistory] = useState<{ role: 'user' | 'model', text: string }[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [isChatting, setIsChatting] = useState(false);
  const [isSavingContext, setIsSavingContext] = useState(false);
  const [hasLoadedContext, setHasLoadedContext] = useState(false);

  const addBookField = () => {
    if (books.length < 3) {
      setBooks([...books, '']);
    }
  };

  const removeBookField = (index: number) => {
    const newBooks = books.filter((_, i) => i !== index);
    setBooks(newBooks.length ? newBooks : ['']);
  };

  const updateBook = (index: number, value: string) => {
    const newBooks = [...books];
    newBooks[index] = value;
    setBooks(newBooks);
  };

  const getHash = (data: any) => {
    return JSON.stringify(data);
  };

  const checkCache = async (hash: string) => {
    const path = 'analysisCache';
    try {
      const q = query(collection(db, path), where('inputHash', '==', hash), limit(1));
      const querySnapshot = await getDocs(q);
      if (!querySnapshot.empty) {
        return querySnapshot.docs[0].data().result;
      }
      return null;
    } catch (error) {
      // Don't fail the whole operation if cache fails
      console.error("Cache check failed", error);
      return null;
    }
  };

  const saveToCache = async (hash: string, result: string) => {
    if (!user) return; // Only authenticated users can contribute to the cache
    const path = 'analysisCache';
    try {
      await addDoc(collection(db, path), {
        inputHash: hash,
        result,
        timestamp: serverTimestamp()
      });
    } catch (error) {
      console.error("Failed to save to cache", error);
    }
  };

  const saveToHistory = async (result: string) => {
    if (!user) return;
    const path = 'searchHistory';
    try {
      const historyData: any = {
        userId: user.uid,
        inputMode,
        analysisResult: result,
        timestamp: serverTimestamp()
      };
      if (inputMode === 'books') {
        historyData.books = books.filter(b => b.trim() !== '');
        historyData.userThemes = userThemes;
      } else if (inputMode === 'synthesis') {
        historyData.frameMechanic = frameMechanic;
        historyData.worldSystem = worldSystem;
        historyData.plotInput = plotInput;
        historyData.selectedStructure = selectedStructure;
        historyData.selectedGenre = selectedGenre;
      } else if (inputMode === 'characters') {
        historyData.char1 = char1;
        historyData.char2 = char2;
        historyData.charReferenceBooks = charReferenceBooks;
      }
      const docRef = await addDoc(collection(db, path), historyData);
      setCurrentHistoryId(docRef.id);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path, { currentUser: user });
    }
  };

  const fetchHistory = async () => {
    if (!user) return;
    setIsLoadingHistory(true);
    const path = 'searchHistory';
    try {
      const q = query(
        collection(db, path), 
        where('userId', '==', user.uid), 
        orderBy('timestamp', 'desc'), 
        limit(20)
      );
      const querySnapshot = await getDocs(q);
      const historyList = querySnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setHistory(historyList);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path, { currentUser: user });
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const exportToTxt = (content: string, filename: string) => {
    const element = document.createElement("a");
    const file = new Blob([content], {type: 'text/plain'});
    element.href = URL.createObjectURL(file);
    element.download = filename;
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  const handleAnalyze = async () => {
    let inputData: any;
    if (inputMode === 'books') {
      const validBooks = books.filter(b => b.trim() !== '');
      if (validBooks.length === 0) return;
      inputData = { mode: 'books', books: validBooks, userThemes };
    } else if (inputMode === 'synthesis') {
      if (!frameMechanic.trim() && !worldSystem.trim() && !plotInput.trim()) return;
      inputData = { mode: 'synthesis', frameMechanic, worldSystem, plotInput, selectedStructure, selectedGenre };
    } else if (inputMode === 'characters') {
      if (!char1.trim() || !char2.trim() || !charReferenceBooks.trim()) return;
      inputData = { mode: 'characters', char1, char2, charReferenceBooks };
    }

    setIsAnalyzing(true);
    setMasterpieceResult(null);
    setCurrentHistoryId(null);
    setStoryHash(null);
    try {
      const hash = getHash(inputData);
      const cachedResult = await checkCache(hash);
      
      let result: string;
      if (cachedResult) {
        result = cachedResult;
      } else {
        if (inputMode === 'books') {
          result = await analyzeBooks(inputData.books, userThemes);
        } else if (inputMode === 'synthesis') {
          result = await synthesizeStory(frameMechanic, worldSystem, plotInput, selectedStructure, selectedGenre);
        } else {
          result = await synthesizeCharacters(char1, char2, charReferenceBooks.split(',').map(b => b.trim()));
        }
        if (result) {
          await saveToCache(hash, result);
        }
      }

      setAnalysisResult(result || "Analysis failed. Please try again.");
      setCurrentView('analysis');
      
      if (result && user) {
        await saveToHistory(result);
      }
    } catch (error) {
      console.error(error);
      setAnalysisResult("An error occurred during analysis.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleGenerateMasterpiece = async () => {
    if (!analysisResult) return;
    setIsAnalyzing(true);
    setStoryHash(null);
    try {
      // Pass worldSystem if we are in synthesis mode to lock the rules
      const rules = inputMode === 'synthesis' ? worldSystem : undefined;
      const result = await generateMasterpiece(analysisResult, rules);
      setMasterpieceResult(result);
      setCurrentView('masterpiece');

      // Update history with masterpiece result if we have a current history ID
      if (user && currentHistoryId && result) {
        const path = 'searchHistory';
        try {
          const docRef = doc(db, path, currentHistoryId);
          await updateDoc(docRef, {
            masterpieceResult: result
          });
        } catch (error) {
          console.error("Failed to update history with masterpiece", error);
        }
      }
    } catch (error) {
      console.error(error);
      setMasterpieceResult("An error occurred during masterpiece generation.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const generateStoryHash = () => {
    if (!masterpieceResult) return;
    // Simple hash generation for demonstration
    const timestamp = new Date().getTime().toString(16);
    const randomStr = Math.random().toString(36).substring(2, 10);
    const hash = `TM-${timestamp}-${randomStr}`.toUpperCase();
    setStoryHash(hash);
    setSignature(null);
  };

  const connectWallet = async () => {
    setWalletError(null);
    if (typeof window.ethereum === 'undefined') {
      setWalletError('Please install MetaMask to use this feature.');
      return;
    }

    setIsConnectingWallet(true);
    try {
      const provider = new ethers.BrowserProvider(window.ethereum);
      const accounts = await provider.send("eth_requestAccounts", []);
      setWalletAddress(accounts[0]);
    } catch (error) {
      console.error("Failed to connect to MetaMask:", error);
      setWalletError('Failed to connect to MetaMask. Please try again.');
    } finally {
      setIsConnectingWallet(false);
    }
  };

  const signStoryHash = async () => {
    if (!walletAddress || !storyHash) return;
    setWalletError(null);

    try {
      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const sig = await signer.signMessage(`Story Hash: ${storyHash}`);
      setSignature(sig);
    } catch (error) {
      console.error("Failed to sign story hash:", error);
      setWalletError('Failed to sign story hash. Please try again.');
    }
  };

  const loadStoryContext = async () => {
    if (!user) return;
    try {
      const q = query(collection(db, 'storyContexts'), where('__name__', '==', user.uid), limit(1));
      const querySnapshot = await getDocs(q);
      if (!querySnapshot.empty) {
        const data = querySnapshot.docs[0].data();
        setStoryContext({
          characters: data.characters || '',
          plotPoints: data.plotPoints || '',
          themes: data.themes || ''
        });
      }
      setHasLoadedContext(true);
    } catch (error) {
      console.error("Failed to load story context", error);
    }
  };

  const saveStoryContext = async () => {
    if (!user) return;
    setIsSavingContext(true);
    try {
      const { setDoc, doc } = await import('firebase/firestore');
      await setDoc(doc(db, 'storyContexts', user.uid), {
        ...storyContext,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      console.error("Failed to save story context", error);
    } finally {
      setIsSavingContext(false);
    }
  };

  const handleSendMessage = async () => {
    if (!chatInput.trim()) return;
    
    const newMessage = chatInput.trim();
    setChatInput('');
    setChatHistory(prev => [...prev, { role: 'user', text: newMessage }]);
    setIsChatting(true);

    try {
      const { brainstormChat } = await import('./services/gemini');
      const response = await brainstormChat(newMessage, chatHistory, storyContext);
      setChatHistory(prev => [...prev, { role: 'model', text: response }]);
    } catch (error) {
      console.error("Failed to send message", error);
      setChatHistory(prev => [...prev, { role: 'model', text: "Sorry, I encountered an error while thinking. Please try again." }]);
    } finally {
      setIsChatting(false);
    }
  };

  const handleDeepDive = async () => {
    if (!user) return;
    const prompt = "Deep Dive: Generate a detailed history and backstory for the characters based on our current story context. Explain specifically what events in their past synthesized to make them act the way they do now.";
    setChatHistory(prev => [...prev, { role: 'user', text: prompt }]);
    setIsChatting(true);

    try {
      const { brainstormChat } = await import('./services/gemini');
      const response = await brainstormChat(prompt, chatHistory, storyContext);
      setChatHistory(prev => [...prev, { role: 'model', text: response }]);
    } catch (error) {
      console.error("Failed to send deep dive message", error);
      setChatHistory(prev => [...prev, { role: 'model', text: "Sorry, I encountered an error while thinking. Please try again." }]);
    } finally {
      setIsChatting(false);
    }
  };

  useEffect(() => {
    if (currentView === 'sandbox' && user && !hasLoadedContext) {
      loadStoryContext();
    }
  }, [currentView, user, hasLoadedContext]);

  return (
    <div className="min-h-screen bg-paper selection:bg-accent/20">
      {/* Navigation */}
      <nav className="border-b border-ink/10 px-6 py-4 flex justify-between items-center sticky top-0 bg-paper/80 backdrop-blur-md z-50">
        <div className="flex items-center gap-2 cursor-pointer" onClick={() => setCurrentView('input')}>
          <Book className="w-6 h-6 text-accent" />
          <span className="font-serif text-xl font-bold tracking-tight">Muse Emma</span>
        </div>
        <div className="flex gap-6 text-sm font-medium uppercase tracking-widest text-ink/60">
          <button 
            onClick={() => setCurrentView('input')}
            className={cn("hover:text-accent transition-colors", currentView === 'input' && "text-accent")}
          >
            Study
          </button>
          {user && (
            <button 
              onClick={() => {
                setCurrentView('history');
                fetchHistory();
              }}
              className={cn("hover:text-accent transition-colors", currentView === 'history' && "text-accent")}
            >
              History
            </button>
          )}
          {user && (
            <button 
              onClick={() => setCurrentView('sandbox')}
              className={cn("hover:text-accent transition-colors", currentView === 'sandbox' && "text-accent")}
            >
              Sandbox
            </button>
          )}
          {analysisResult && (
            <button 
              onClick={() => setCurrentView('analysis')}
              className={cn("hover:text-accent transition-colors", currentView === 'analysis' && "text-accent")}
            >
              Analysis
            </button>
          )}
          {masterpieceResult && (
            <button 
              onClick={() => setCurrentView('masterpiece')}
              className={cn("hover:text-accent transition-colors", currentView === 'masterpiece' && "text-accent")}
            >
              Masterpiece
            </button>
          )}
        </div>
        <div className="flex items-center gap-4">
          <button
            onClick={() => setDarkMode(!darkMode)}
            className="p-2 rounded-full hover:bg-ink/5 text-ink/40 hover:text-accent transition-all"
            title={darkMode ? "Switch to Day Mode" : "Switch to Night Mode"}
          >
            {darkMode ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          {walletAddress ? (
            <div className="flex items-center gap-2 bg-ink/5 px-4 py-2 rounded-full border border-ink/10">
              <Wallet size={14} className="text-accent" />
              <span className="text-[10px] font-mono text-ink/60">
                {walletAddress.slice(0, 6)}...{walletAddress.slice(-4)}
              </span>
            </div>
          ) : (
            <div className="relative">
              <button 
                onClick={connectWallet}
                disabled={isConnectingWallet}
                className="flex items-center gap-2 text-ink/40 hover:text-accent transition-colors text-xs font-bold uppercase tracking-widest"
              >
                {isConnectingWallet ? (
                  <div className="w-3 h-3 border border-accent/30 border-t-accent rounded-full animate-spin" />
                ) : (
                  <Wallet size={14} />
                )}
                <span>Connect Wallet</span>
              </button>
              {walletError && currentView !== 'masterpiece' && (
                <div className="absolute top-full right-0 mt-2 w-48 bg-destructive text-paper text-[10px] p-2 rounded shadow-lg z-50">
                  {walletError}
                </div>
              )}
            </div>
          )}
          {loading ? (
            <div className="w-5 h-5 border-2 border-accent/30 border-t-accent rounded-full animate-spin" />
          ) : user ? (
            <div className="flex items-center gap-3">
              <div className="text-right hidden sm:block">
                <p className="text-[10px] uppercase tracking-widest text-ink/40 font-bold">Authenticated</p>
                <p className="text-xs font-serif italic">{user.displayName || user.email}</p>
              </div>
              <button 
                onClick={logout}
                className="p-2 text-ink/40 hover:text-destructive transition-colors"
                title="Logout"
              >
                <LogOut size={20} />
              </button>
            </div>
          ) : (
            <button 
              onClick={login}
              className="flex items-center gap-2 bg-accent text-paper px-4 py-2 rounded-full text-xs font-bold uppercase tracking-widest hover:shadow-lg hover:shadow-accent/20 transition-all"
            >
              <LogIn size={14} />
              <span>Login</span>
            </button>
          )}
        </div>
      </nav>

      <main className="max-w-6xl mx-auto px-6 py-12 md:py-20">
        <AnimatePresence mode="wait">
          {currentView === 'input' && (
            <motion.div
              key="input"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-12 max-w-4xl mx-auto"
            >
              <div className="text-center space-y-4">
                <h1 className="text-5xl md:text-7xl font-serif font-light leading-tight">
                  Uncover the <span className="italic">Soul</span> of Stories.
                </h1>
                <p className="text-xl text-ink/60 max-w-2xl mx-auto font-serif italic">
                  {inputMode === 'books' 
                    ? "Enter up to three books to analyze their themes, compare their structures, and spark your next masterpiece."
                    : inputMode === 'synthesis'
                    ? "Synthesize your story's core mechanics, world rules, and plot into a cohesive narrative framework."
                    : "Synthesize two characters to create a legacy character with deep internal conflict."}
                </p>
              </div>

              <div className="flex justify-center gap-4 mb-8">
                <button
                  onClick={() => setInputMode('books')}
                  className={cn(
                    "px-6 py-2 rounded-full text-sm font-medium transition-all",
                    inputMode === 'books' ? "bg-accent text-paper" : "bg-ink/5 text-ink/40 hover:bg-ink/10"
                  )}
                >
                  Book Study
                </button>
                <button
                  onClick={() => setInputMode('synthesis')}
                  className={cn(
                    "px-6 py-2 rounded-full text-sm font-medium transition-all",
                    inputMode === 'synthesis' ? "bg-accent text-paper" : "bg-ink/5 text-ink/40 hover:bg-ink/10"
                  )}
                >
                  Creative Synthesis
                </button>
                <button
                  onClick={() => setInputMode('characters')}
                  className={cn(
                    "px-6 py-2 rounded-full text-sm font-medium transition-all",
                    inputMode === 'characters' ? "bg-accent text-paper" : "bg-ink/5 text-ink/40 hover:bg-ink/10"
                  )}
                >
                  Character Synthesis
                </button>
              </div>

              <div className="space-y-6 max-w-xl mx-auto">
                {inputMode === 'books' ? (
                  <>
                    {books.map((book, index) => (
                      <motion.div 
                        layout
                        key={index}
                        className="relative group"
                      >
                        <input
                          type="text"
                          placeholder={`Book Title ${index + 1} (e.g., The Great Gatsby)`}
                          value={book}
                          onChange={(e) => updateBook(index, e.target.value)}
                          className="w-full bg-transparent border-b-2 border-ink/10 py-4 px-2 text-2xl font-serif focus:outline-none focus:border-accent transition-colors placeholder:text-ink/20"
                        />
                        {books.length > 1 && (
                          <button 
                            onClick={() => removeBookField(index)}
                            className="absolute right-0 top-1/2 -translate-y-1/2 p-2 text-ink/20 hover:text-destructive transition-colors"
                          >
                            <X size={20} />
                          </button>
                        )}
                      </motion.div>
                    ))}

                    <div className="flex flex-col gap-4 pt-4">
                      {books.length < 3 && (
                        <button 
                          onClick={addBookField}
                          className="flex items-center gap-2 text-accent font-medium hover:opacity-80 transition-opacity"
                        >
                          <Sparkles size={18} />
                          <span>Add another book to compare</span>
                        </button>
                      )}

                      <div className="space-y-2 pt-4">
                        <label className="text-xs uppercase tracking-widest text-accent font-bold">Key Themes (Optional)</label>
                        <textarea
                          placeholder="e.g., Existential dread, the illusion of time, the cost of ambition..."
                          value={userThemes}
                          onChange={(e) => setUserThemes(e.target.value)}
                          className="w-full bg-transparent border-b-2 border-ink/10 py-2 px-2 text-xl font-serif focus:outline-none focus:border-accent transition-colors placeholder:text-ink/20 resize-none h-24"
                        />
                        <p className="text-[10px] text-ink/40 italic">Providing specific themes helps the AI focus its analysis on what matters most to you.</p>
                      </div>
                      
                      <button
                        disabled={isAnalyzing || books.every(b => !b.trim())}
                        onClick={handleAnalyze}
                        className="w-full bg-accent text-paper py-4 rounded-full text-lg font-medium hover:shadow-xl hover:shadow-accent/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                      >
                        {isAnalyzing ? (
                          <div className="w-6 h-6 border-2 border-paper/30 border-t-paper rounded-full animate-spin" />
                        ) : (
                          <>
                            <Search size={20} />
                            <span>Analyze Themes</span>
                          </>
                        )}
                      </button>
                    </div>
                  </>
                ) : inputMode === 'synthesis' ? (
                  <div className="space-y-8">
                    <div className="space-y-2">
                      <label className="text-xs uppercase tracking-widest text-accent font-bold">Frame Mechanic</label>
                      <textarea
                        placeholder="e.g., Unreliable narrator, non-linear timeline, epistolary format..."
                        value={frameMechanic}
                        onChange={(e) => setFrameMechanic(e.target.value)}
                        className="w-full bg-transparent border-b-2 border-ink/10 py-2 px-2 text-xl font-serif focus:outline-none focus:border-accent transition-colors placeholder:text-ink/20 resize-none h-24"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs uppercase tracking-widest text-accent font-bold">World System</label>
                      <textarea
                        placeholder="e.g., Magic fueled by memory, dystopian corporate city-state..."
                        value={worldSystem}
                        onChange={(e) => setWorldSystem(e.target.value)}
                        className="w-full bg-transparent border-b-2 border-ink/10 py-2 px-2 text-xl font-serif focus:outline-none focus:border-accent transition-colors placeholder:text-ink/20 resize-none h-24"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs uppercase tracking-widest text-accent font-bold">Plot / Premise</label>
                      <textarea
                        placeholder="e.g., A detective discovers they are the killer, a journey to the edge of the world..."
                        value={plotInput}
                        onChange={(e) => setPlotInput(e.target.value)}
                        className="w-full bg-transparent border-b-2 border-ink/10 py-2 px-2 text-xl font-serif focus:outline-none focus:border-accent transition-colors placeholder:text-ink/20 resize-none h-24"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <div className="space-y-2">
                        <label className="text-xs uppercase tracking-widest text-accent font-bold flex justify-between items-center">
                          <span>Narrative Structure</span>
                          {selectedStructure && (
                            <button onClick={() => setSelectedStructure('')} className="text-ink/30 hover:text-destructive transition-colors">
                              <RotateCcw size={12} />
                            </button>
                          )}
                        </label>
                        <div className="relative">
                          <select
                            value={selectedStructure}
                            onChange={(e) => setSelectedStructure(e.target.value)}
                            className="w-full appearance-none bg-ink/5 border-none rounded-xl px-4 py-3 text-sm font-serif focus:ring-1 focus:ring-accent cursor-pointer"
                          >
                            <option value="">Auto-Detect Structure</option>
                            {NARRATIVE_STRUCTURES.map(s => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </select>
                          <ChevronDown size={14} className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-ink/40" />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="text-xs uppercase tracking-widest text-accent font-bold flex justify-between items-center">
                          <span>Target Genre</span>
                          {selectedGenre && (
                            <button onClick={() => setSelectedGenre('')} className="text-ink/30 hover:text-destructive transition-colors">
                              <Trash2 size={12} />
                            </button>
                          )}
                        </label>
                        <div className="relative">
                          <select
                            value={selectedGenre}
                            onChange={(e) => setSelectedGenre(e.target.value)}
                            className="w-full appearance-none bg-ink/5 border-none rounded-xl px-4 py-3 text-sm font-serif focus:ring-1 focus:ring-accent cursor-pointer"
                          >
                            <option value="">Auto-Detect Genre</option>
                            <option value="None">Don't Focus on Genre</option>
                            {GENRES.map(g => (
                              <option key={g} value={g}>{g}</option>
                            ))}
                          </select>
                          <ChevronDown size={14} className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-ink/40" />
                        </div>
                      </div>
                    </div>
                    
                    <button
                      disabled={isAnalyzing || (!frameMechanic.trim() && !worldSystem.trim() && !plotInput.trim())}
                      onClick={handleAnalyze}
                      className="w-full bg-accent text-paper py-4 rounded-full text-lg font-medium hover:shadow-xl hover:shadow-accent/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                    >
                      {isAnalyzing ? (
                        <div className="w-6 h-6 border-2 border-paper/30 border-t-paper rounded-full animate-spin" />
                      ) : (
                        <>
                          <Wand2 size={20} />
                          <span>Synthesize Framework</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-8">
                    <div className="space-y-2">
                      <label className="text-xs uppercase tracking-widest text-accent font-bold">Character 1</label>
                      <input
                        type="text"
                        placeholder="e.g., Jay Gatsby"
                        value={char1}
                        onChange={(e) => setChar1(e.target.value)}
                        className="w-full bg-transparent border-b-2 border-ink/10 py-2 px-2 text-xl font-serif focus:outline-none focus:border-accent transition-colors placeholder:text-ink/20"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs uppercase tracking-widest text-accent font-bold">Character 2</label>
                      <input
                        type="text"
                        placeholder="e.g., Holden Caulfield"
                        value={char2}
                        onChange={(e) => setChar2(e.target.value)}
                        className="w-full bg-transparent border-b-2 border-ink/10 py-2 px-2 text-xl font-serif focus:outline-none focus:border-accent transition-colors placeholder:text-ink/20"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs uppercase tracking-widest text-accent font-bold">Reference Books</label>
                      <textarea
                        placeholder="e.g., The Great Gatsby, The Catcher in the Rye"
                        value={charReferenceBooks}
                        onChange={(e) => setCharReferenceBooks(e.target.value)}
                        className="w-full bg-transparent border-b-2 border-ink/10 py-2 px-2 text-xl font-serif focus:outline-none focus:border-accent transition-colors placeholder:text-ink/20 resize-none h-24"
                      />
                    </div>
                    
                    <button
                      disabled={isAnalyzing || (!char1.trim() || !char2.trim() || !charReferenceBooks.trim())}
                      onClick={handleAnalyze}
                      className="w-full bg-accent text-paper py-4 rounded-full text-lg font-medium hover:shadow-xl hover:shadow-accent/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                    >
                      {isAnalyzing ? (
                        <div className="w-6 h-6 border-2 border-paper/30 border-t-paper rounded-full animate-spin" />
                      ) : (
                        <>
                          <Users size={20} />
                          <span>Synthesize Characters</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {currentView === 'history' && (
            <motion.div
              key="history"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-12 max-w-4xl mx-auto"
            >
              <div className="text-center space-y-4">
                <h2 className="text-4xl font-serif italic">Your Literary Journey</h2>
                <p className="text-ink/60 font-serif italic">Revisit your previous thematic studies and story frameworks.</p>
              </div>

              {isLoadingHistory ? (
                <div className="flex flex-col items-center gap-4 py-20">
                  <div className="w-12 h-12 border-4 border-accent/20 border-t-accent rounded-full animate-spin" />
                  <p className="text-sm uppercase tracking-widest font-medium text-accent animate-pulse">Retrieving Archives...</p>
                </div>
              ) : history.length > 0 ? (
                <div className="grid gap-6">
                  {history.map((item) => (
                    <div 
                      key={item.id}
                      className="bg-paper border border-ink/5 p-6 rounded-2xl hover:shadow-xl hover:shadow-ink/5 transition-all cursor-pointer group"
                      onClick={() => {
                        // Restore inputs
                        setInputMode(item.inputMode);
                        if (item.inputMode === 'books') {
                          setBooks(item.books || ['']);
                          setUserThemes(item.userThemes || '');
                        } else if (item.inputMode === 'synthesis') {
                          setFrameMechanic(item.frameMechanic || '');
                          setWorldSystem(item.worldSystem || '');
                          setPlotInput(item.plotInput || '');
                          setSelectedStructure(item.selectedStructure || '');
                          setSelectedGenre(item.selectedGenre || '');
                        } else if (item.inputMode === 'characters') {
                          setChar1(item.char1 || '');
                          setChar2(item.char2 || '');
                          setCharReferenceBooks(item.charReferenceBooks || '');
                        }

                        setAnalysisResult(item.analysisResult);
                        setMasterpieceResult(item.masterpieceResult || null);
                        setCurrentHistoryId(item.id);
                        
                        if (item.masterpieceResult) {
                          setCurrentView('masterpiece');
                        } else {
                          setCurrentView('analysis');
                        }
                      }}
                    >
                      <div className="flex justify-between items-start mb-4">
                        <div className="flex items-center gap-2">
                          <div className={cn(
                            "p-2 rounded-lg",
                            item.inputMode === 'books' ? "bg-accent/10 text-accent" : item.inputMode === 'characters' ? "bg-accent/10 text-accent" : "bg-ink/5 text-ink"
                          )}>
                            {item.inputMode === 'books' ? <BookOpen size={18} /> : item.inputMode === 'characters' ? <Users size={18} /> : <Wand2 size={18} />}
                          </div>
                          <div>
                            <p className="text-[10px] uppercase tracking-widest text-ink/40 font-bold">
                              {item.inputMode === 'books' ? 'Book Study' : item.inputMode === 'characters' ? 'Character Synthesis' : 'Creative Synthesis'}
                            </p>
                            <p className="text-sm text-ink/60">
                              {item.timestamp?.toDate ? item.timestamp.toDate().toLocaleDateString() : 'Recent'}
                            </p>
                          </div>
                        </div>
                        <ChevronRight size={20} className="text-ink/20 group-hover:text-accent transition-colors" />
                      </div>
                      
                      <div className="space-y-2">
                        {item.inputMode === 'books' ? (
                          <p className="font-serif text-lg italic">
                            {item.books?.join(' vs ')}
                          </p>
                        ) : item.inputMode === 'characters' ? (
                          <p className="font-serif text-lg italic">
                            {item.char1} &times; {item.char2}
                          </p>
                        ) : (
                          <p className="font-serif text-lg italic line-clamp-1">
                            {item.plotInput || item.frameMechanic || item.worldSystem}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-20 space-y-4">
                  <History size={48} className="mx-auto text-ink/10" />
                  <p className="text-ink/40 font-serif italic">No archives found. Start a new study to build your history.</p>
                  <button 
                    onClick={() => setCurrentView('input')}
                    className="text-accent font-bold uppercase tracking-widest text-xs hover:underline"
                  >
                    Begin Study
                  </button>
                </div>
              )}
            </motion.div>
          )}

          {currentView === 'analysis' && analysisResult && (
            <motion.div
              key="analysis"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-12 max-w-4xl mx-auto"
            >
              <div className="flex justify-between items-end border-b border-ink/10 pb-8">
                <div className="space-y-2">
                  <span className="text-xs uppercase tracking-widest text-accent font-bold">Thematic Study</span>
                  <h2 className="text-4xl font-serif italic">Comparative Analysis</h2>
                </div>
                <div className="flex gap-4">
                  <button 
                    onClick={() => exportToTxt(analysisResult, 'analysis.txt')}
                    className="flex items-center gap-2 text-ink/60 hover:text-ink transition-colors"
                  >
                    <Download size={18} />
                    <span>Export</span>
                  </button>
                  <button 
                    onClick={handleGenerateMasterpiece}
                    disabled={isAnalyzing}
                    className="flex items-center gap-2 bg-accent/10 text-accent px-6 py-3 rounded-full hover:bg-accent hover:text-paper transition-all"
                  >
                    {isAnalyzing ? (
                      <div className="w-5 h-5 border-2 border-accent/30 border-t-accent rounded-full animate-spin" />
                    ) : (
                      <Sparkles size={18} />
                    )}
                    <span>Generate Masterpiece</span>
                  </button>
                </div>
              </div>

              <div className="markdown-body">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{analysisResult}</ReactMarkdown>
              </div>

              <div className="pt-12 border-t border-ink/10 flex justify-center">
                <button 
                  onClick={() => setCurrentView('input')}
                  className="text-ink/40 hover:text-ink transition-colors flex items-center gap-2"
                >
                  <History size={18} />
                  <span>New Analysis</span>
                </button>
              </div>
            </motion.div>
          )}

          {currentView === 'masterpiece' && masterpieceResult && (
            <motion.div
              key="masterpiece"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="space-y-12 max-w-4xl mx-auto"
            >
              <div className="flex justify-between items-end border-b border-ink/10 pb-8">
                <div className="space-y-2">
                  <span className="text-xs uppercase tracking-widest text-accent font-bold">Muse Emma's Creation</span>
                  <h2 className="text-4xl font-serif italic">Story Masterpiece</h2>
                </div>
                <div className="flex gap-4">
                  <button 
                    onClick={() => exportToTxt(masterpieceResult, 'masterpiece.txt')}
                    className="flex items-center gap-2 text-ink/60 hover:text-ink transition-colors"
                  >
                    <Download size={18} />
                    <span>Export</span>
                  </button>
                  <button 
                    onClick={() => setCurrentView('analysis')}
                    className="flex items-center gap-2 text-ink/60 hover:text-ink transition-colors"
                  >
                    <Layers size={18} />
                    <span>Back to Analysis</span>
                  </button>
                </div>
              </div>

              <div className="bg-paper border border-ink/5 shadow-2xl shadow-ink/5 p-12 rounded-[2rem] relative overflow-hidden">
                <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-accent/20 via-accent to-accent/20" />
                
                {storyHash && (
                  <div className="mb-8 p-6 bg-ink/5 rounded-2xl border border-ink/10 space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <Hash className="text-accent" size={24} />
                        <div>
                          <p className="text-xs uppercase tracking-widest text-ink/60 font-bold">Digital Proof of Creation</p>
                          <p className="font-mono text-sm text-ink">{storyHash}</p>
                        </div>
                      </div>
                      <div className="text-xs text-ink/40 font-mono">
                        {new Date().toISOString()}
                      </div>
                    </div>
                    
                    {signature ? (
                      <div className="pt-4 border-t border-ink/10">
                        <p className="text-[10px] uppercase tracking-widest text-accent font-bold mb-1">Cryptographic Signature</p>
                        <p className="font-mono text-[10px] text-ink/40 break-all bg-paper/50 p-2 rounded-lg border border-ink/5">
                          {signature}
                        </p>
                      </div>
                    ) : walletAddress ? (
                      <div className="space-y-2">
                        <button 
                          onClick={signStoryHash}
                          className="w-full bg-accent/10 text-accent py-2 rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-accent hover:text-paper transition-all"
                        >
                          Sign Proof with Wallet
                        </button>
                        {walletError && (
                          <p className="text-xs text-destructive text-center">{walletError}</p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <button 
                          onClick={connectWallet}
                          className="w-full bg-ink/5 text-ink/40 py-2 rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-ink/10 transition-all flex items-center justify-center gap-2"
                        >
                          <Wallet size={14} />
                          Connect Wallet to Sign Proof
                        </button>
                        {walletError && (
                          <p className="text-xs text-destructive text-center">{walletError}</p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="markdown-body">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{masterpieceResult}</ReactMarkdown>
                </div>
              </div>

              <div className="pt-12 border-t border-ink/10 flex justify-center gap-6">
                {!storyHash && (
                  <button 
                    onClick={generateStoryHash}
                    className="text-accent hover:text-accent/80 transition-colors flex items-center gap-2 font-medium"
                  >
                    <Hash size={18} />
                    <span>Generate Story Hash</span>
                  </button>
                )}
                <button 
                  onClick={() => setCurrentView('input')}
                  className="text-ink/40 hover:text-ink transition-colors flex items-center gap-2"
                >
                  <History size={18} />
                  <span>Start a New Journey</span>
                </button>
              </div>
            </motion.div>
          )}
          {currentView === 'sandbox' && user && (
            <motion.div
              key="sandbox"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-8"
            >
              {/* Context Panel */}
              <div className="lg:col-span-1 space-y-6 bg-paper border border-ink/5 shadow-xl shadow-ink/5 p-8 rounded-[2rem]">
                <div className="space-y-2">
                  <h3 className="text-xl font-serif italic text-accent">Story Context</h3>
                  <p className="text-xs text-ink/40 uppercase tracking-widest font-bold">The foundation of your narrative</p>
                </div>
                
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-xs uppercase tracking-widest text-ink/60 font-bold">Characters</label>
                    <textarea
                      placeholder="Describe your main characters, their flaws, and goals..."
                      value={storyContext.characters}
                      onChange={(e) => setStoryContext(prev => ({ ...prev, characters: e.target.value }))}
                      className="w-full bg-ink/5 border-none rounded-xl py-3 px-4 text-sm font-serif focus:ring-1 focus:ring-accent resize-none h-32"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs uppercase tracking-widest text-ink/60 font-bold">Plot Points</label>
                    <textarea
                      placeholder="Outline the major beats, inciting incident, or climax..."
                      value={storyContext.plotPoints}
                      onChange={(e) => setStoryContext(prev => ({ ...prev, plotPoints: e.target.value }))}
                      className="w-full bg-ink/5 border-none rounded-xl py-3 px-4 text-sm font-serif focus:ring-1 focus:ring-accent resize-none h-32"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs uppercase tracking-widest text-ink/60 font-bold">Themes</label>
                    <textarea
                      placeholder="What is this story really about? (e.g., The cost of ambition)"
                      value={storyContext.themes}
                      onChange={(e) => setStoryContext(prev => ({ ...prev, themes: e.target.value }))}
                      className="w-full bg-ink/5 border-none rounded-xl py-3 px-4 text-sm font-serif focus:ring-1 focus:ring-accent resize-none h-32"
                    />
                  </div>
                  <button
                    onClick={saveStoryContext}
                    disabled={isSavingContext}
                    className="w-full bg-accent text-paper py-3 rounded-xl text-sm font-bold uppercase tracking-widest hover:shadow-lg hover:shadow-accent/20 transition-all disabled:opacity-50"
                  >
                    {isSavingContext ? 'Saving...' : 'Save Context'}
                  </button>
                </div>
              </div>

              {/* Chat Panel */}
              <div className="lg:col-span-2 flex flex-col bg-paper border border-ink/5 shadow-xl shadow-ink/5 rounded-[2rem] overflow-hidden h-[800px]">
                <div className="p-6 border-b border-ink/5 bg-ink/5">
                  <h3 className="text-xl font-serif italic text-accent">Brainstorming Muse</h3>
                  <p className="text-xs text-ink/40 uppercase tracking-widest font-bold">Chat with your literary intelligence</p>
                </div>
                
                <div className="flex-1 overflow-y-auto p-6 space-y-6">
                  {chatHistory.length === 0 && (
                    <div className="text-center text-ink/40 font-serif italic mt-20">
                      <Sparkles className="w-8 h-8 mx-auto mb-4 opacity-50" />
                      <p>Hello. I am Muse Emma.</p>
                      <p>Save your story context on the left, then ask me anything.</p>
                    </div>
                  )}
                  {chatHistory.map((msg, idx) => (
                    <div key={idx} className={cn("flex", msg.role === 'user' ? "justify-end" : "justify-start")}>
                      <div className={cn(
                        "max-w-[80%] rounded-2xl p-4",
                        msg.role === 'user' ? "bg-accent text-paper" : "bg-ink/5 text-ink"
                      )}>
                        {msg.role === 'user' ? (
                          <p className="text-sm">{msg.text}</p>
                        ) : (
                          <div className="markdown-body text-sm">
                            <ReactMarkdown>{msg.text}</ReactMarkdown>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {isChatting && (
                    <div className="flex justify-start">
                      <div className="bg-ink/5 text-ink rounded-2xl p-4 flex items-center gap-2">
                        <div className="w-2 h-2 bg-accent rounded-full animate-bounce" />
                        <div className="w-2 h-2 bg-accent rounded-full animate-bounce" style={{ animationDelay: '0.2s' }} />
                        <div className="w-2 h-2 bg-accent rounded-full animate-bounce" style={{ animationDelay: '0.4s' }} />
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-4 border-t border-ink/5 bg-paper space-y-4">
                  <div className="flex justify-center">
                    <button
                      onClick={handleDeepDive}
                      disabled={isChatting}
                      className="text-xs uppercase tracking-widest font-bold text-accent bg-accent/10 px-4 py-2 rounded-full hover:bg-accent hover:text-paper transition-all disabled:opacity-50"
                    >
                      Generate Character History (Deep Dive)
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                      placeholder="Ask for ideas, prompts, or character development..."
                      className="flex-1 bg-ink/5 border-none rounded-full py-3 px-6 text-sm focus:ring-1 focus:ring-accent outline-none"
                    />
                    <button
                      onClick={handleSendMessage}
                      disabled={isChatting || !chatInput.trim()}
                      className="bg-accent text-paper p-3 rounded-full hover:shadow-lg hover:shadow-accent/20 transition-all disabled:opacity-50"
                    >
                      <Wand2 size={20} />
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

        </AnimatePresence>
      </main>

      {/* Footer */}
      <footer className="max-w-4xl mx-auto px-6 py-12 border-t border-ink/5 text-center text-ink/30 text-xs uppercase tracking-[0.2em]">
        &copy; 2026 Muse Emma &bull; Crafted for the literary soul
      </footer>
    </div>
  );
}
