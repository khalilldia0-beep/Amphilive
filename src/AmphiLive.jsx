import React, { useState, useEffect, useMemo, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  arrayUnion,
  arrayRemove,
  increment
} from 'firebase/firestore';
import {
  Send,
  ThumbsUp,
  CheckCircle2,
  Clock,
  Radio,
  Users,
  GraduationCap,
  Copy,
  Check,
  Volume2,
  VolumeX,
  Pause,
  Play,
  ArrowLeft,
  EyeOff,
  Sparkles,
  Plus,
  Lock,
  MessageSquare,
  AlertCircle,
  Filter,
  Archive,
  LogOut
} from 'lucide-react';

// Initialisation Firebase hors du composant
const firebaseConfig =
  typeof __firebase_config !== "undefined"
    ? JSON.parse(__firebase_config)
    : {
        apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "",
        authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "",
        projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "",
        storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "",
        messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "",
        appId: import.meta.env.VITE_FIREBASE_APP_ID || "",
      };

// Catégories de questions adaptées à un amphithéâtre universitaire
const CATEGORIES = [
  { id: 'Question', label: 'Question', color: 'bg-blue-100 text-blue-800 border-blue-200' },
  { id: 'Clarification', label: 'Clarification', color: 'bg-amber-100 text-amber-800 border-amber-200' },
  { id: 'Exemple', label: 'Exemple demandé', color: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  { id: 'Hors-micro', label: 'Hors-micro / Son', color: 'bg-rose-100 text-rose-800 border-rose-200' }
];

// Données de démonstration pré-remplies pour la FSJP / UCAD
const DEMO_SESSIONS = [
  {
    code: 'FSJP-101',
    title: 'Droit Constitutionnel — L1 Cohorte A',
    professor: 'Pr. M. Diop',
    room: 'Amphi A (FSJP)',
    pin: '1234',
    isOpen: true,
    questions: [
      {
        text: "Quelle est la différence pratique entre le contrôle de constitutionnalité par voie d'action et par voie d'exception au Sénégal ?",
        category: 'Clarification',
        isAnonymous: true,
        authorName: '',
        status: 'pending',
        votesCount: 14,
        offsetMs: 1000 * 60 * 12
      },
      {
        text: "Est-ce que le Conseil constitutionnel peut s'autosaisir en cas de désaccord entre l'exécutif et l'Assemblée nationale ?",
        category: 'Question',
        isAnonymous: false,
        authorName: 'Aïssatou N.',
        status: 'in_progress',
        votesCount: 9,
        offsetMs: 1000 * 60 * 7
      },
      {
        text: "Professeur, pouvez-vous donner un exemple concret d'acte de gouvernement non susceptible de recours ?",
        category: 'Exemple',
        isAnonymous: true,
        authorName: '',
        status: 'answered',
        votesCount: 6,
        offsetMs: 1000 * 60 * 25
      }
    ]
  },
  {
    code: 'FSJP-204',
    title: 'Droit des Obligations — L2',
    professor: 'Pr. F. Sarr',
    room: 'Amphi B (FSJP)',
    pin: '2026',
    isOpen: true,
    questions: [
      {
        text: "Dans la responsabilité contractuelle, la mise en demeure est-elle toujours obligatoire avant de demander des dommages et intérêts ?",
        category: 'Question',
        isAnonymous: true,
        authorName: '',
        status: 'pending',
        votesCount: 11,
        offsetMs: 1000 * 60 * 5
      },
      {
        text: "Le micro grésille un peu au fond de l'amphi côté droit, on a raté l'article du COCC cité.",
        category: 'Hors-micro',
        isAnonymous: true,
        authorName: '',
        status: 'pending',
        votesCount: 4,
        offsetMs: 1000 * 60 * 2
      }
    ]
  }
];

// Son de notification discret via Web Audio API
const playNotificationChime = () => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12); // A5
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch (err) {
    // Ignore si l'audio est bloqué par le navigateur
  }
};

// Formatage simple de l'heure
const formatTime = (timestamp) => {
  if (!timestamp) return '';
  const d = new Date(timestamp);
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
};

// Badge de catégorie
const CategoryBadge = ({ categoryId }) => {
  const cat = CATEGORIES.find((c) => c.id === categoryId) || CATEGORIES[0];
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${cat.color}`}>
      {cat.label}
    </span>
  );
};

// Badge de statut
const StatusBadge = ({ status }) => {
  if (status === 'in_progress') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-600 animate-pulse" />
        En cours de réponse
      </span>
    );
  }
  if (status === 'answered') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
        <CheckCircle2 className="w-3 h-3" />
        Répondue
      </span>
    );
  }
  if (status === 'archived') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
        <Archive className="w-3 h-3" />
        Archivée
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
      <Clock className="w-3 h-3" />
      En attente
    </span>
  );
};

export default function App() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);

  // Navigation : 'home' | 'student' | 'professor'
  const [view, setView] = useState('home');
  const [activeSessionCode, setActiveSessionCode] = useState('');

  // Données synchronisées en temps réel depuis Firestore
  const [sessions, setSessions] = useState([]);
  const [questions, setQuestions] = useState([]);

  // État UI / notifications
  const [toast, setToast] = useState(null);
  const [isInitializingDemo, setIsInitializingDemo] = useState(false);

  // Authentification Firebase (Règle 3 : auth d'abord)
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error('Erreur authentification:', err);
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Écoute des sessions publiques
  useEffect(() => {
    if (!user) return;
    const sessionsRef = collection(db, 'artifacts', appId, 'public', 'data', 'sessions');
    const unsubscribe = onSnapshot(
      sessionsRef,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setSessions(list);
      },
      (err) => console.error('Erreur lecture sessions:', err)
    );
    return () => unsubscribe();
  }, [user]);

  // Écoute des questions publiques
  useEffect(() => {
    if (!user) return;
    const questionsRef = collection(db, 'artifacts', appId, 'public', 'data', 'questions');
    const unsubscribe = onSnapshot(
      questionsRef,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        setQuestions(list);
      },
      (err) => console.error('Erreur lecture questions:', err)
    );
    return () => unsubscribe();
  }, [user]);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3200);
  };

  // Session active courante
  const activeSession = useMemo(
    () => sessions.find((s) => s.code === activeSessionCode) || null,
    [sessions, activeSessionCode]
  );

  // Questions de la session active
  const sessionQuestions = useMemo(
    () => questions.filter((q) => q.sessionCode === activeSessionCode),
    [questions, activeSessionCode]
  );

  // Charger une session de démonstration (ou la créer si absente)
  const openDemoSession = async (demoConfig, targetRole = 'student') => {
    if (!user) return;
    setIsInitializingDemo(true);
    try {
      const existing = sessions.find((s) => s.code === demoConfig.code);
      if (!existing) {
        const sessionDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'sessions', demoConfig.code);
        await setDoc(sessionDocRef, {
          code: demoConfig.code,
          title: demoConfig.title,
          professor: demoConfig.professor,
          room: demoConfig.room,
          pin: demoConfig.pin,
          isOpen: demoConfig.isOpen,
          createdAt: Date.now(),
          createdBy: user.uid
        });

        // Ajout des questions d'exemple
        const questionsRef = collection(db, 'artifacts', appId, 'public', 'data', 'questions');
        const now = Date.now();
        for (const q of demoConfig.questions) {
          await addDoc(questionsRef, {
            sessionCode: demoConfig.code,
            text: q.text,
            category: q.category,
            isAnonymous: q.isAnonymous,
            authorName: q.authorName,
            authorId: 'demo-seed',
            status: q.status,
            votesCount: q.votesCount,
            voters: [],
            createdAt: now - q.offsetMs
          });
        }
      }
      setActiveSessionCode(demoConfig.code);
      setView(targetRole);
      showToast(`Session ${demoConfig.code} ouverte (${targetRole === 'professor' ? 'Mode Professeur' : 'Mode Étudiant'})`);
    } catch (err) {
      console.error('Erreur démo:', err);
      showToast('Impossible de charger la session de démo.', 'error');
    } finally {
      setIsInitializingDemo(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-6">
        <div className="w-12 h-12 rounded-2xl bg-[#0F172A] flex items-center justify-center mb-4 animate-pulse">
          <Radio className="w-6 h-6 text-[#059669]" />
        </div>
        <h1 className="text-xl font-bold text-[#0F172A]">AmphiLive</h1>
        <p className="text-sm text-slate-500 mt-1">Connexion en temps réel...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] font-sans antialiased">
      {/* Notification Toast */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 w-[90%] max-w-md pointer-events-none">
          <div
            className={`px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 border ${
              toast.type === 'error'
                ? 'bg-rose-900 text-white border-rose-700'
                : 'bg-[#0F172A] text-white border-slate-700'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-300 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      {view === 'home' && (
        <HomeView
          user={user}
          sessions={sessions}
          onJoinStudent={(code) => {
            setActiveSessionCode(code);
            setView('student');
          }}
          onJoinProfessor={(code) => {
            setActiveSessionCode(code);
            setView('professor');
          }}
          onOpenDemo={openDemoSession}
          isInitializingDemo={isInitializingDemo}
          showToast={showToast}
        />
      )}

      {view === 'student' && (
        <StudentView
          user={user}
          session={activeSession}
          sessionCode={activeSessionCode}
          questions={sessionQuestions}
          onBack={() => setView('home')}
          showToast={showToast}
        />
      )}

      {view === 'professor' && (
        <ProfessorView
          user={user}
          session={activeSession}
          sessionCode={activeSessionCode}
          questions={sessionQuestions}
          onBack={() => setView('home')}
          showToast={showToast}
        />
      )}
    </div>
  );
}

/* =========================================================================
   ÉCRAN D'ACCUEIL & CHOIX DU RÔLE
   ========================================================================= */
function HomeView({ user, sessions, onJoinStudent, onJoinProfessor, onOpenDemo, isInitializingDemo, showToast }) {
  const [roleTab, setRoleTab] = useState('student'); // 'student' | 'professor'
  const [joinCode, setJoinCode] = useState('');
  const [profMode, setProfMode] = useState('create'); // 'create' | 'resume'

  // Formulaire création de session professeur
  const [courseTitle, setCourseTitle] = useState('');
  const [profName, setProfName] = useState('');
  const [roomName, setRoomName] = useState('Amphi A — FSJP');
  const [customCode, setCustomCode] = useState('');
  const [profPin, setProfPin] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Formulaire reprise session professeur
  const [resumeCode, setResumeCode] = useState('');
  const [resumePin, setResumePin] = useState('');

  const handleStudentJoin = (e) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (!cleaned) {
      showToast('Veuillez saisir un code de session (ex: FSJP-101).', 'error');
      return;
    }
    const found = sessions.find((s) => s.code === cleaned);
    if (!found) {
      showToast(`Aucune session active avec le code ${cleaned}.`, 'error');
      return;
    }
    onJoinStudent(cleaned);
  };

  const handleCreateSession = async (e) => {
    e.preventDefault();
    if (!courseTitle.trim()) {
      showToast('Veuillez indiquer l’intitulé du cours.', 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const randomNum = Math.floor(100 + Math.random() * 899);
      const code = (customCode.trim() || `FSJP-${randomNum}`).toUpperCase().replace(/\s+/g, '-');
      const sessionDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'sessions', code);
      await setDoc(sessionDocRef, {
        code,
        title: courseTitle.trim(),
        professor: profName.trim() || 'Enseignant FSJP',
        room: roomName.trim() || 'Amphithéâtre FSJP',
        pin: profPin.trim() || '',
        isOpen: true,
        createdAt: Date.now(),
        createdBy: user?.uid || 'anon'
      });
      showToast(`Session ${code} créée ! Partagez ce code à l'amphithéâtre.`);
      onJoinProfessor(code);
    } catch (err) {
      console.error(err);
      showToast('Erreur lors de la création de la session.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResumeProfessor = (e) => {
    e.preventDefault();
    const cleaned = resumeCode.trim().toUpperCase();
    const found = sessions.find((s) => s.code === cleaned);
    if (!found) {
      showToast(`Session ${cleaned} introuvable.`, 'error');
      return;
    }
    if (found.pin && found.pin !== resumePin.trim()) {
      showToast('Code PIN professeur incorrect.', 'error');
      return;
    }
    onJoinProfessor(cleaned);
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* En-tête académique */}
      <header className="bg-[#0F172A] text-white px-4 pt-8 pb-10 rounded-b-3xl shadow-md">
        <div className="max-w-lg mx-auto">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#1E3A8A] border border-blue-400/30 flex items-center justify-center shadow-inner">
                <Radio className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight leading-none">AmphiLive</h1>
                <span className="text-xs text-slate-300">FSJP • UCAD Dakar</span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-2.5 py-1 rounded-full">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Temps réel
            </span>
          </div>
          <p className="text-slate-200 text-sm sm:text-base leading-relaxed">
            Posez vos questions au professeur <strong className="text-white">depuis votre place</strong> en amphithéâtre, sans vous déplacer ni tendre de papier.
          </p>
        </div>
      </header>

      <main className="flex-1 px-4 -mt-5 pb-10 max-w-lg mx-auto w-full space-y-6">
        {/* Sélecteur de rôle */}
        <div className="bg-white p-1.5 rounded-2xl shadow-sm border border-slate-200 grid grid-cols-2 gap-1.5">
          <button
            onClick={() => setRoleTab('student')}
            className={`flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-semibold transition-all ${
              roleTab === 'student'
                ? 'bg-[#0F172A] text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Users className="w-4 h-4" />
            Espace Étudiant
          </button>
          <button
            onClick={() => setRoleTab('professor')}
            className={`flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-semibold transition-all ${
              roleTab === 'professor'
                ? 'bg-[#1E3A8A] text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <GraduationCap className="w-4 h-4" />
            Espace Professeur
          </button>
        </div>

        {/* Panneau Étudiant */}
        {roleTab === 'student' && (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-[#0F172A]">Rejoindre un cours en direct</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Saisissez le code affiché au tableau ou projeté par le professeur.
              </p>
            </div>

            <form onSubmit={handleStudentJoin} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5 uppercase tracking-wider">
                  Code de session
                </label>
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Ex : FSJP-101"
                  className="w-full px-4 py-3.5 rounded-xl border border-slate-300 text-lg font-bold tracking-widest text-center uppercase focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] focus:border-transparent"
                />
              </div>
              <button
                type="submit"
                className="w-full py-3.5 bg-[#059669] hover:bg-emerald-700 text-white font-semibold rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2"
              >
                Rejoindre l'amphithéâtre
                <Send className="w-4 h-4" />
              </button>
            </form>

            {/* Sessions actives existantes */}
            {sessions.length > 0 && (
              <div className="pt-4 border-t border-slate-100">
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
                  Sessions actives en ce moment
                </h3>
                <div className="space-y-2.5">
                  {sessions.slice(0, 5).map((s) => (
                    <button
                      key={s.code}
                      onClick={() => onJoinStudent(s.code)}
                      className="w-full text-left p-3.5 rounded-xl border border-slate-200 hover:border-[#1E3A8A] hover:bg-blue-50/40 transition-all flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold px-2 py-0.5 rounded bg-[#0F172A] text-white">
                            {s.code}
                          </span>
                          {s.isOpen ? (
                            <span className="text-[11px] font-medium text-emerald-700 flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              Ouvert
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-amber-700">En pause</span>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-[#0F172A] truncate mt-1">{s.title}</p>
                        <p className="text-xs text-slate-500 truncate">
                          {s.professor} • {s.room}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-[#1E3A8A] shrink-0">Entrer →</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Panneau Professeur */}
        {roleTab === 'professor' && (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-5">
            <div className="flex gap-2 p-1 bg-slate-100 rounded-xl">
              <button
                onClick={() => setProfMode('create')}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${
                  profMode === 'create' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-slate-600'
                }`}
              >
                Nouveau cours
              </button>
              <button
                onClick={() => setProfMode('resume')}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${
                  profMode === 'resume' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-slate-600'
                }`}
              >
                Reprendre une session
              </button>
            </div>

            {profMode === 'create' ? (
              <form onSubmit={handleCreateSession} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Intitulé du cours *
                  </label>
                  <input
                    type="text"
                    required
                    value={courseTitle}
                    onChange={(e) => setCourseTitle(e.target.value)}
                    placeholder="Ex : Droit Administratif — L2"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nom du professeur
                    </label>
                    <input
                      type="text"
                      value={profName}
                      onChange={(e) => setProfName(e.target.value)}
                      placeholder="Ex : Pr. Diop"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Amphithéâtre
                    </label>
                    <input
                      type="text"
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      placeholder="Amphi A"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Code personnalisé
                    </label>
                    <input
                      type="text"
                      value={customCode}
                      onChange={(e) => setCustomCode(e.target.value.toUpperCase())}
                      placeholder="Auto (FSJP-...)"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                      <Lock className="w-3 h-3" /> PIN (optionnel)
                    </label>
                    <input
                      type="password"
                      value={profPin}
                      onChange={(e) => setProfPin(e.target.value)}
                      placeholder="Ex : 1234"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3.5 bg-[#1E3A8A] hover:bg-blue-900 disabled:opacity-60 text-white font-semibold rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2 mt-2"
                >
                  <Plus className="w-4 h-4" />
                  {isSubmitting ? 'Création...' : 'Lancer la session en direct'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleResumeProfessor} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Code de la session *
                  </label>
                  <input
                    type="text"
                    required
                    value={resumeCode}
                    onChange={(e) => setResumeCode(e.target.value.toUpperCase())}
                    placeholder="Ex : FSJP-101"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm uppercase font-bold tracking-wider focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Code PIN professeur (si défini)
                  </label>
                  <input
                    type="password"
                    value={resumePin}
                    onChange={(e) => setResumePin(e.target.value)}
                    placeholder="Code PIN"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-3.5 bg-[#1E3A8A] hover:bg-blue-900 text-white font-semibold rounded-xl shadow-sm transition-colors"
                >
                  Ouvrir le pupitre professeur
                </button>
              </form>
            )}
          </div>
        )}

        {/* Sessions de démonstration rapide */}
        <section className="bg-gradient-to-br from-slate-900 to-[#1E3A8A] rounded-2xl p-5 text-white shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <h3 className="text-sm font-bold">Tester immédiatement (Démo pré-remplie)</h3>
          </div>
          <p className="text-xs text-slate-200 mb-4">
            Ouvrez une session FSJP avec des questions réalistes déjà posées pour tester les deux interfaces.
          </p>
          <div className="space-y-2.5">
            {DEMO_SESSIONS.map((demo) => (
              <div
                key={demo.code}
                className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div>
                  <span className="text-[11px] font-bold text-amber-300">{demo.code} • PIN: {demo.pin}</span>
                  <p className="text-sm font-semibold leading-snug">{demo.title}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    disabled={isInitializingDemo}
                    onClick={() => onOpenDemo(demo, 'student')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold transition-colors"
                  >
                    Vue Étudiant
                  </button>
                  <button
                    disabled={isInitializingDemo}
                    onClick={() => onOpenDemo(demo, 'professor')}
                    className="px-3 py-1.5 rounded-lg bg-white text-[#0F172A] hover:bg-slate-100 text-xs font-semibold transition-colors"
                  >
                    Vue Prof
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

/* =========================================================================
   INTERFACE ÉTUDIANT (MOBILE-FIRST, ÉPURÉE ET RAPIDE)
   ========================================================================= */
function StudentView({ user, session, sessionCode, questions, onBack, showToast }) {
  const [questionText, setQuestionText] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [authorName, setAuthorName] = useState('');
  const [category, setCategory] = useState('Question');
  const [isSending, setIsSending] = useState(false);
  const [filter, setFilter] = useState('all'); // 'all' | 'top' | 'mine'

  const MAX_CHARS = 280;

  const handleSendQuestion = async (e) => {
    e.preventDefault();
    if (!session?.isOpen) {
      showToast('Le professeur a mis en pause l’envoi de nouvelles questions.', 'error');
      return;
    }
    const trimmed = questionText.trim();
    if (!trimmed) {
      showToast('Écrivez votre question avant d’envoyer.', 'error');
      return;
    }
    setIsSending(true);
    try {
      const questionsRef = collection(db, 'artifacts', appId, 'public', 'data', 'questions');
      await addDoc(questionsRef, {
        sessionCode,
        text: trimmed,
        category,
        isAnonymous,
        authorName: isAnonymous ? '' : authorName.trim() || 'Étudiant',
        authorId: user?.uid || 'anon',
        status: 'pending',
        votesCount: 1,
        voters: user?.uid ? [user.uid] : [],
        createdAt: Date.now()
      });
      setQuestionText('');
      showToast('Question envoyée au professeur !');
    } catch (err) {
      console.error('Erreur envoi question:', err);
      showToast('Erreur lors de l’envoi.', 'error');
    } finally {
      setIsSending(false);
    }
  };

  const handleVote = async (q) => {
    if (!user) return;
    const hasVoted = Array.isArray(q.voters) && q.voters.includes(user.uid);
    const qRef = doc(db, 'artifacts', appId, 'public', 'data', 'questions', q.id);
    try {
      if (hasVoted) {
        await updateDoc(qRef, {
          voters: arrayRemove(user.uid),
          votesCount: increment(-1)
        });
      } else {
        await updateDoc(qRef, {
          voters: arrayUnion(user.uid),
          votesCount: increment(1)
        });
      }
    } catch (err) {
      console.error('Erreur vote:', err);
    }
  };

  const visibleQuestions = useMemo(() => {
    let list = questions.filter((q) => q.status !== 'archived');
    if (filter === 'mine') {
      list = list.filter((q) => q.authorId === user?.uid);
    }
    if (filter === 'top') {
      list = [...list].sort((a, b) => (b.votesCount || 0) - (a.votesCount || 0));
    } else {
      list = [...list].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }
    return list;
  }, [questions, filter, user]);

  return (
    <div className="min-h-screen flex flex-col pb-12">
      {/* En-tête compact */}
      <header className="sticky top-0 z-30 bg-[#0F172A] text-white px-4 py-3 shadow-md">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={onBack}
              aria-label="Retour"
              className="p-2 -ml-2 rounded-xl hover:bg-white/10 transition-colors shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold bg-[#1E3A8A] px-2 py-0.5 rounded text-white">
                  {sessionCode}
                </span>
                {session?.isOpen ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    En direct
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300">
                    <Pause className="w-3 h-3" /> En pause
                  </span>
                )}
              </div>
              <h1 className="text-sm font-bold truncate mt-0.5">
                {session?.title || 'Chargement du cours...'}
              </h1>
            </div>
          </div>
          <span className="text-[11px] text-slate-300 hidden sm:inline shrink-0">
            {session?.room}
          </span>
        </div>
      </header>

      <main className="max-w-lg mx-auto w-full px-4 pt-4 space-y-5">
        {/* Formulaire ultra-rapide */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
          <form onSubmit={handleSendQuestion} className="space-y-3.5">
            <div className="flex items-center justify-between">
              <label className="text-sm font-bold text-[#0F172A] flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-[#1E3A8A]" />
                Poser une question
              </label>
              <span
                className={`text-xs font-medium ${
                  questionText.length > MAX_CHARS - 30 ? 'text-rose-600' : 'text-slate-400'
                }`}
              >
                {questionText.length}/{MAX_CHARS}
              </span>
            </div>

            <textarea
              rows={3}
              maxLength={MAX_CHARS}
              disabled={!session?.isOpen}
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder={
                session?.isOpen
                  ? 'Ex : Pouvez-vous réexpliquer le dernier arrêt cité ?'
                  : 'Les questions sont temporairement en pause...'
              }
              className="w-full p-3.5 rounded-xl border border-slate-300 text-base text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] resize-none disabled:bg-slate-100"
            />

            {/* Catégories rapides */}
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => (
                <button
                  type="button"
                  key={cat.id}
                  onClick={() => setCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                    category === cat.id
                      ? 'bg-[#0F172A] text-white border-[#0F172A]'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Toggle Anonyme */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setIsAnonymous(!isAnonymous)}
                className="flex items-center gap-2.5 text-left"
              >
                <div
                  className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                    isAnonymous ? 'bg-[#059669] justify-end' : 'bg-slate-300 justify-start'
                  }`}
                >
                  <div className="w-5 h-5 rounded-full bg-white shadow-sm" />
                </div>
                <span className="text-xs font-semibold text-slate-700">
                  {isAnonymous ? 'Mode anonyme activé' : 'Afficher mon nom'}
                </span>
              </button>

              {!isAnonymous && (
                <input
                  type="text"
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder="Votre prénom / nom"
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] sm:w-44"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={isSending || !session?.isOpen}
              className="w-full py-3.5 bg-[#059669] hover:bg-emerald-700 disabled:bg-slate-300 text-white font-bold rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 text-sm"
            >
              <Send className="w-4 h-4" />
              {isSending ? 'Envoi...' : 'Envoyer au professeur'}
            </button>
          </form>
        </section>

        {/* Flux des questions en temps réel */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-1.5">
              <Filter className="w-4 h-4 text-slate-500" />
              Questions de l'amphi ({visibleQuestions.length})
            </h2>
            <div className="flex bg-slate-200/70 p-0.5 rounded-lg">
              {[
                { id: 'all', label: 'Toutes' },
                { id: 'top', label: 'Top +1' },
                { id: 'mine', label: 'Mes ?' }
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFilter(f.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                    filter === f.id ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {visibleQuestions.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center">
              <p className="text-sm font-medium text-slate-600">Aucune question pour le moment.</p>
              <p className="text-xs text-slate-400 mt-1">
                Soyez le premier à poser une question depuis votre place !
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleQuestions.map((q) => {
                const hasVoted = Array.isArray(q.voters) && q.voters.includes(user?.uid);
                return (
                  <article
                    key={q.id}
                    className={`bg-white rounded-2xl border p-4 shadow-xs transition-all ${
                      q.status === 'in_progress'
                        ? 'border-amber-400 ring-1 ring-amber-200'
                        : q.status === 'answered'
                        ? 'border-emerald-200 bg-emerald-50/30 opacity-90'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-2 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <CategoryBadge categoryId={q.category} />
                          <StatusBadge status={q.status} />
                        </div>
                        <p className="text-sm sm:text-base font-medium text-[#0F172A] leading-snug break-words">
                          {q.text}
                        </p>
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-medium">
                            {q.isAnonymous ? 'Anonyme' : q.authorName || 'Étudiant'}
                          </span>
                          <span>•</span>
                          <span>{formatTime(q.createdAt)}</span>
                        </div>
                      </div>

                      {/* Bouton Vote +1 */}
                      <button
                        onClick={() => handleVote(q)}
                        className={`flex flex-col items-center justify-center min-w-[54px] py-2.5 px-2 rounded-xl border font-bold transition-all active:scale-95 ${
                          hasVoted
                            ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] shadow-sm'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#1E3A8A]'
                        }`}
                      >
                        <ThumbsUp className={`w-4 h-4 mb-0.5 ${hasVoted ? 'fill-white' : ''}`} />
                        <span className="text-xs">{q.votesCount || 0}</span>
                        <span className="text-[9px] font-medium opacity-80 leading-none mt-0.5">
                          Moi aussi
                        </span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

/* =========================================================================
   INTERFACE PROFESSEUR (PUPITRE TÉLÉPHONE, FORTE LISIBILITÉ)
   ========================================================================= */
function ProfessorView({ session, sessionCode, questions, onBack, showToast }) {
  const [tab, setTab] = useState('pending'); // 'pending' | 'answered' | 'all'
  const [sortBy, setSortBy] = useState('votes'); // 'votes' | 'recent'
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [copied, setCopied] = useState(false);
  const [flashNew, setFlashNew] = useState(false);

  const prevCountRef = useRef(questions.length);

  // Alerte sonore & flash visuel quand une nouvelle question arrive
  useEffect(() => {
    if (questions.length > prevCountRef.current) {
      if (soundEnabled) playNotificationChime();
      setFlashNew(true);
      setTimeout(() => setFlashNew(false), 1000);
    }
    prevCountRef.current = questions.length;
  }, [questions.length, soundEnabled]);

  const pendingCount = useMemo(
    () => questions.filter((q) => q.status === 'pending' || q.status === 'in_progress').length,
    [questions]
  );

  const answeredCount = useMemo(
    () => questions.filter((q) => q.status === 'answered').length,
    [questions]
  );

  const filteredQuestions = useMemo(() => {
    let list = [...questions];
    if (tab === 'pending') {
      list = list.filter((q) => q.status === 'pending' || q.status === 'in_progress');
    } else if (tab === 'answered') {
      list = list.filter((q) => q.status === 'answered');
    }

    // Les questions "En cours" restent toujours visibles en haut dans l'onglet En attente
    list.sort((a, b) => {
      if (tab === 'pending') {
        if (a.status === 'in_progress' && b.status !== 'in_progress') return -1;
        if (b.status === 'in_progress' && a.status !== 'in_progress') return 1;
      }
      if (sortBy === 'votes') {
        const diff = (b.votesCount || 0) - (a.votesCount || 0);
        if (diff !== 0) return diff;
      }
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    return list;
  }, [questions, tab, sortBy]);

  const updateQuestionStatus = async (qId, status) => {
    try {
      const qRef = doc(db, 'artifacts', appId, 'public', 'data', 'questions', qId);
      await updateDoc(qRef, { status });
      const labels = {
        in_progress: 'Question marquée en cours de réponse',
        answered: 'Question marquée comme répondue',
        archived: 'Question archivée',
        pending: 'Question remise en attente'
      };
      showToast(labels[status] || 'Statut mis à jour');
    } catch (err) {
      console.error(err);
      showToast('Impossible de mettre à jour la question.', 'error');
    }
  };

  const toggleSessionOpen = async () => {
    if (!session) return;
    try {
      const sRef = doc(db, 'artifacts', appId, 'public', 'data', 'sessions', sessionCode);
      await updateDoc(sRef, { isOpen: !session.isOpen });
      showToast(!session.isOpen ? 'Questions ouvertes aux étudiants' : 'Réception mise en pause');
    } catch (err) {
      console.error(err);
    }
  };

  const handleCopyCode = async () => {
    const shareText = `Rejoignez le cours "${session?.title || ''}" sur AmphiLive avec le code : ${sessionCode}`;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareText);
      }
      setCopied(true);
      showToast('Code copié pour partage !');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast(`Code de session : ${sessionCode}`);
    }
  };

  return (
    <div
      className={`min-h-screen flex flex-col pb-14 transition-colors duration-300 ${
        flashNew ? 'bg-amber-50' : 'bg-[#F8FAFC]'
      }`}
    >
      {/* Bandeau supérieur professeur */}
      <header className="sticky top-0 z-30 bg-[#0F172A] text-white px-4 py-3.5 shadow-md">
        <div className="max-w-2xl mx-auto space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                onClick={onBack}
                className="p-2 -ml-2 rounded-xl hover:bg-white/10 transition-colors shrink-0"
                title="Quitter le pupitre"
              >
                <LogOut className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <p className="text-[11px] text-slate-300 uppercase tracking-wider font-semibold">
                  Pupitre Professeur
                </p>
                <h1 className="text-sm sm:text-base font-bold truncate">
                  {session?.title || sessionCode}
                </h1>
              </div>
            </div>

            <button
              onClick={() => setSoundEnabled(!soundEnabled)}
              className={`p-2.5 rounded-xl border transition-colors shrink-0 ${
                soundEnabled
                  ? 'bg-white/10 border-white/20 text-emerald-300'
                  : 'bg-white/5 border-white/10 text-slate-400'
              }`}
              title={soundEnabled ? 'Couper le son' : 'Activer le son'}
            >
              {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>
          </div>

          {/* Code en grand + Actions rapides */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white/10 border border-white/15 rounded-2xl p-3">
            <div className="flex items-center gap-3">
              <div>
                <span className="block text-[10px] text-slate-300 uppercase tracking-widest">
                  Code amphi
                </span>
                <span className="text-2xl sm:text-3xl font-black tracking-widest text-white leading-none">
                  {sessionCode}
                </span>
              </div>
              <button
                onClick={handleCopyCode}
                className="px-3 py-2 rounded-xl bg-white text-[#0F172A] text-xs font-bold flex items-center gap-1.5 hover:bg-slate-100 active:scale-95 transition-all"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copié' : 'Copier'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <div className="text-right mr-1">
                <span className="block text-[10px] text-slate-300">En attente</span>
                <span className="text-xl font-black text-amber-300 leading-none">{pendingCount}</span>
              </div>
              <button
                onClick={toggleSessionOpen}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                  session?.isOpen
                    ? 'bg-emerald-500 hover:bg-emerald-600 text-white'
                    : 'bg-amber-500 hover:bg-amber-600 text-white'
                }`}
              >
                {session?.isOpen ? (
                  <>
                    <Pause className="w-3.5 h-3.5" /> Pause
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" /> Ouvrir
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto w-full px-4 pt-4 space-y-4">
        {/* Barre d'onglets & tri */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex bg-slate-200/80 p-1 rounded-xl gap-1">
            {[
              { id: 'pending', label: `En attente (${pendingCount})` },
              { id: 'answered', label: `Répondues (${answeredCount})` },
              { id: 'all', label: `Tout (${questions.length})` }
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex-1 sm:flex-none px-3 py-2 rounded-lg text-xs font-bold transition-all ${
                  tab === t.id ? 'bg-[#0F172A] text-white shadow-sm' : 'text-slate-600'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-end gap-1.5">
            <span className="text-xs text-slate-500 font-medium">Trier :</span>
            <button
              onClick={() => setSortBy('votes')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                sortBy === 'votes'
                  ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                  : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              Plus votées
            </button>
            <button
              onClick={() => setSortBy('recent')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                sortBy === 'recent'
                  ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                  : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              Plus récentes
            </button>
          </div>
        </div>

        {/* Cartes de questions optimisées pour lecture rapide debout */}
        {filteredQuestions.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center">
            <p className="text-base font-semibold text-slate-600">
              {tab === 'pending'
                ? 'Aucune question en attente.'
                : 'Aucune question dans cet onglet.'}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Les nouvelles questions des étudiants apparaîtront ici instantanément.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredQuestions.map((q) => (
              <article
                key={q.id}
                className={`bg-white rounded-2xl border-2 p-5 shadow-sm transition-all ${
                  q.status === 'in_progress'
                    ? 'border-amber-500 bg-amber-50/40'
                    : q.status === 'answered'
                    ? 'border-emerald-200 opacity-85'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <CategoryBadge categoryId={q.category} />
                    <StatusBadge status={q.status} />
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0F172A] text-white text-sm font-black shrink-0">
                    <ThumbsUp className="w-3.5 h-3.5" />
                    {q.votesCount || 0}
                  </div>
                </div>

                {/* Texte en grande typographie contrastée */}
                <p className="text-lg sm:text-xl font-bold text-[#0F172A] leading-snug mb-3 break-words">
                  {q.text}
                </p>

                <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-4">
                  <span>{q.isAnonymous ? 'Étudiant anonyme' : q.authorName || 'Étudiant'}</span>
                  <span>•</span>
                  <span>{formatTime(q.createdAt)}</span>
                </div>

                {/* Boutons d'action rapides */}
                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100">
                  {q.status !== 'in_progress' ? (
                    <button
                      onClick={() => updateQuestionStatus(q.id, 'in_progress')}
                      className="py-2.5 px-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Radio className="w-4 h-4 shrink-0" />
                      En cours
                    </button>
                  ) : (
                    <button
                      onClick={() => updateQuestionStatus(q.id, 'pending')}
                      className="py-2.5 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Clock className="w-4 h-4 shrink-0" />
                      En attente
                    </button>
                  )}

                  {q.status !== 'answered' ? (
                    <button
                      onClick={() => updateQuestionStatus(q.id, 'answered')}
                      className="py-2.5 px-2 rounded-xl bg-[#059669] hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      Répondue
                    </button>
                  ) : (
                    <button
                      onClick={() => updateQuestionStatus(q.id, 'pending')}
                      className="py-2.5 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Clock className="w-4 h-4 shrink-0" />
                      Rouvrir
                    </button>
                  )}

                  <button
                    onClick={() => updateQuestionStatus(q.id, 'archived')}
                    className="py-2.5 px-2 rounded-xl bg-slate-100 hover:bg-rose-100 hover:text-rose-800 text-slate-600 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <EyeOff className="w-4 h-4 shrink-0" />
                    Masquer
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
