import React, { useState, useEffect, useMemo } from "react";
import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously, onAuthStateChanged } from "firebase/auth";
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  updateDoc,
  onSnapshot,
} from "firebase/firestore";
import {
  Crown,
  Users,
  Trophy,
  AlertTriangle,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
  Shuffle,
  Copy,
  Check,
  Play,
  Send,
  RefreshCw,
  LogOut,
  HelpCircle,
  Sparkles,
  Flame,
  Award,
} from "lucide-react";

// ==========================================
// Firebase 設定（設定済み）
// ==========================================
const firebaseConfig = {
  apiKey: "AIzaSyDPMaM0Nr4UG0TYJ__qJPeZf-m-bO2sAO0",
  authDomain: "my-ranking-party.firebaseapp.com",
  projectId: "my-ranking-party",
  storageBucket: "my-ranking-party.firebasestorage.app",
  messagingSenderId: "166973264228",
  appId: "1:166973264228:web:e428dde1b2f3c14f7caa71",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const COLLECTION_NAME = "my_tier_rooms";

// ==========================================
// お題プリセット（ランダム生成用）
// ==========================================
const SAMPLE_TOPICS_5 = [
  {
    topic: "好きなコンビニスイーツランキング！（最下位は絶対買わない物）",
    items: [
      "プレミアムロールケーキ",
      "濃厚生チョコクレープ",
      "とろけるプリン",
      "抹茶わらび餅",
      "チョコミントアイス（歯磨き粉の味）",
    ],
  },
  {
    topic: "無人島に1つだけ持っていくなら？（最下位は一番いらない物）",
    items: [
      "サバイバルナイフ",
      "大型テント",
      "大容量の浄水器",
      "着火剤セット",
      "穴の開いたバケツ",
    ],
  },
  {
    topic: "デートで一番行きたい場所！（最下位は絶対NGな場所）",
    items: [
      "夜景の綺麗なレストラン",
      "水族館",
      "食べ歩きができる観光地",
      "映画館",
      "真夏の満員電車で立ちっぱなし",
    ],
  },
  {
    topic: "許せない遅刻の言い訳ランキング！（最下位は一番腹が立つ言い訳）",
    items: [
      "電車が遅延していた",
      "目覚ましが鳴らなかった",
      "お腹が痛くなった",
      "時計が止まっていた",
      "特に理由はないけど二度寝した",
    ],
  },
];

const SAMPLE_TOPICS_7 = [
  {
    topic: "好きなラーメンの具材TOP7！（最下位は絶対抜く具材）",
    items: [
      "とろとろ半熟味玉",
      "炙りチャーシュー",
      "九条ネギたっぷり",
      "海苔（スープに浸す用）",
      "シャキシャキもやし",
      "メンマ",
      "八角が強烈すぎる謎の肉",
    ],
  },
  {
    topic: "休日の理想の過ごし方TOP7！（最下位は最悪の休日）",
    items: [
      "昼過ぎまで二度寝する",
      "好きな映画やアニメを一気見",
      "美味しいランチを食べに行く",
      "温泉・サウナで整う",
      "友達とオンラインゲーム",
      "部屋の掃除と模様替え",
      "休日出勤＆満員電車",
    ],
  },
];

// ==========================================
// ユーティリティ・採点ロジック（高速ローカル計算）
// ==========================================
function generateRoomId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let result = "";
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

function getOrCreateSessionId() {
  const key = "my_tier_session_id";
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = "player_" + Math.random().toString(36).substring(2, 11) + "_" + Date.now();
    sessionStorage.setItem(key, id);
  }
  return id;
}

function shuffleArray<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// 段階的ペナルティ計算（1位予想=-5, 2位=-4, 3位=-3, 4位=-2, 5〜6位=-1）
function getMinePenalty(guessRankIndex: number) {
  const penaltyMap = [-5, -4, -3, -2, -1, -1];
  return penaltyMap[guessRankIndex] ?? -1;
}

// 1人分の採点結果を高速計算
function calculatePlayerRoundScore(correctList: string[], guessList: string[]) {
  const totalCount = correctList.length;
  const mineItem = correctList[totalCount - 1];
  let exactCount = 0;
  let nearCount = 0;
  let minePenalty = 0;
  let mineGuessRank: number | null = null;

  const details = guessList.map((item, guessIdx) => {
    const actualIdx = correctList.indexOf(item);
    const diff = Math.abs(actualIdx - guessIdx);
    const isMine = item === mineItem;

    let status: "exact" | "near" | "mine_boom" | "mine_safe" | "miss" = "miss";
    let points = 0;

    if (isMine) {
      if (guessIdx === totalCount - 1) {
        status = "mine_safe";
        exactCount++;
        points = 2;
      } else {
        status = "mine_boom";
        minePenalty = getMinePenalty(guessIdx);
        mineGuessRank = guessIdx + 1;
        points = minePenalty;
      }
    } else if (diff === 0) {
      status = "exact";
      exactCount++;
      points = 2;
    } else if (diff === 1) {
      status = "near";
      nearCount++;
      points = 1;
    }

    return {
      item,
      guessRank: guessIdx + 1,
      actualRank: actualIdx + 1,
      status,
      points,
      isMine,
    };
  });

  const isPerfect = exactCount === totalCount;
  const perfectBonus = isPerfect ? 10 : 0;
  const roundScore = exactCount * 2 + nearCount * 1 + perfectBonus + minePenalty;

  return {
    roundScore,
    exactCount,
    nearCount,
    isPerfect,
    perfectBonus,
    minePenalty,
    mineGuessRank,
    details,
  };
}

// ==========================================
// メインコンポーネント
// ==========================================
export default function App() {
  const [userReady, setUserReady] = useState(false);
  const [sessionId] = useState(() => getOrCreateSessionId());

  // 画面入力状態
  const [playerName, setPlayerName] = useState(() => localStorage.getItem("my_tier_name") || "");
  const [joinRoomId, setJoinRoomId] = useState("");
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [roomData, setRoomData] = useState<any>(null);

  // UI状態
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [copied, setCopied] = useState(false);
  const [showRules, setShowRules] = useState(false);

  // 主催（出題）入力状態
  const [mode, setMode] = useState<5 | 7>(5);
  const [topicInput, setTopicInput] = useState("");
  const [itemsInput, setItemsInput] = useState<string[]>(Array(5).fill(""));

  // プレイヤー予想並べ替え状態
  const [guessItems, setGuessItems] = useState<string[]>([]);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // 匿名認証
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (user) {
        setUserReady(true);
      } else {
        signInAnonymously(auth).catch((err) => {
          console.error(err);
          setErrorMsg("認証エラーが発生しました。再読み込みしてください。");
        });
      }
    });
    return () => unsub();
  }, []);

  // Firestore リアルタイム購読
  useEffect(() => {
    if (!activeRoomId || !userReady) return;
    const roomRef = doc(db, COLLECTION_NAME, activeRoomId);
    const unsub = onSnapshot(
      roomRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setRoomData(data);
        } else {
          setErrorMsg("部屋が見つからないか、解散されました。");
          setActiveRoomId(null);
          setRoomData(null);
        }
      },
      (err) => {
        console.error(err);
        setErrorMsg("通信エラーが発生しました。");
      }
    );
    return () => unsub();
  }, [activeRoomId, userReady]);

  // 回答フェーズ切り替わり時にシャッフルされた選択肢を初期化
  useEffect(() => {
    if (!roomData) return;
    if (roomData.status === "guessing" && roomData.shuffledOptions) {
      const myGuess = roomData.guesses?.[sessionId];
      if (myGuess && Array.isArray(myGuess)) {
        setGuessItems(myGuess);
      } else {
        setGuessItems((prev) => {
          if (
            prev.length === roomData.shuffledOptions.length &&
            prev.every((v) => roomData.shuffledOptions.includes(v))
          ) {
            return prev;
          }
          return shuffleArray(roomData.shuffledOptions);
        });
      }
    }
    if (roomData.status === "creating") {
      setGuessItems([]);
      setSubmitting(false);
    }
  }, [roomData?.status, roomData?.currentRoundIndex, roomData?.shuffledOptions, sessionId]);

  // モード変更時の入力欄数調整
  const handleModeChange = (newMode: 5 | 7) => {
    setMode(newMode);
    setItemsInput((prev) => {
      if (newMode === 5) return prev.slice(0, 5);
      const next = [...prev];
      while (next.length < 7) next.push("");
      return next;
    });
  };

  // サンプルお題の自動入力
  const handleFillSample = () => {
    const pool = mode === 5 ? SAMPLE_TOPICS_5 : SAMPLE_TOPICS_7;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    setTopicInput(picked.topic);
    setItemsInput([...picked.items]);
  };

  // 配列の要素入れ替え（上下移動・ドラッグ）
  const moveItem = (list: string[], from: number, to: number) => {
    if (to < 0 || to >= list.length) return list;
    const copy = [...list];
    const [removed] = copy.splice(from, 1);
    copy.splice(to, 0, removed);
    return copy;
  };

  // 部屋を作成
  const handleCreateRoom = async () => {
    const trimmedName = playerName.trim();
    if (!trimmedName) {
      setErrorMsg("ニックネームを入力してください。");
      return;
    }
    setLoading(true);
    setErrorMsg("");
    localStorage.setItem("my_tier_name", trimmedName);

    try {
      const newRoomId = generateRoomId();
      const roomRef = doc(db, COLLECTION_NAME, newRoomId);

      const initialData = {
        roomId: newRoomId,
        status: "creating", // creating | guessing | revealing | game_over
        playerOrder: [sessionId],
        players: {
          [sessionId]: {
            id: sessionId,
            name: trimmedName,
            score: 0,
            joinedAt: Date.now(),
          },
        },
        currentRoundIndex: 0,
        currentHostId: sessionId,
        mode: 5,
        topic: "",
        correctRanking: [],
        shuffledOptions: [],
        guesses: {},
        createdAt: Date.now(),
      };

      await setDoc(roomRef, initialData);
      setActiveRoomId(newRoomId);
    } catch (err) {
      console.error(err);
      setErrorMsg("部屋の作成に失敗しました。ネットワーク接続を確認してください。");
    } finally {
      setLoading(false);
    }
  };

  // 部屋に参加
  const handleJoinRoom = async () => {
    const trimmedName = playerName.trim();
    const cleanCode = joinRoomId.trim().toUpperCase();
    if (!trimmedName) {
      setErrorMsg("ニックネームを入力してください。");
      return;
    }
    if (cleanCode.length < 4) {
      setErrorMsg("正しいルームIDを入力してください。");
      return;
    }
    setLoading(true);
    setErrorMsg("");
    localStorage.setItem("my_tier_name", trimmedName);

    try {
      const roomRef = doc(db, COLLECTION_NAME, cleanCode);
      const snap = await getDoc(roomRef);
      if (!snap.exists()) {
        setErrorMsg("指定されたルームIDが見つかりません。");
        setLoading(false);
        return;
      }

      const data = snap.data();
      const existingPlayers = data.players || {};
      const existingOrder: string[] = data.playerOrder || Object.keys(existingPlayers);

      if (!existingPlayers[sessionId]) {
        const updatedOrder = [...existingOrder, sessionId];
        await updateDoc(roomRef, {
          playerOrder: updatedOrder,
          [`players.${sessionId}`]: {
            id: sessionId,
            name: trimmedName,
            score: 0,
            joinedAt: Date.now(),
          },
        });
      } else {
        await updateDoc(roomRef, {
          [`players.${sessionId}.name`]: trimmedName,
        });
      }

      setActiveRoomId(cleanCode);
    } catch (err) {
      console.error(err);
      setErrorMsg("部屋への参加に失敗しました。");
    } finally {
      setLoading(false);
    }
  };

  // 主催がお題と正解順位を確定して出題開始
  const handlePublishQuestion = async () => {
    if (!activeRoomId || !roomData) return;
    const trimmedTopic = topicInput.trim();
    const cleanedItems = itemsInput.map((s) => s.trim());

    if (!trimmedTopic) {
      setErrorMsg("お題（テーマ）を入力してください。");
      return;
    }
    if (cleanedItems.some((s) => !s)) {
      setErrorMsg(`すべての選択肢（${mode}個）を入力してください。`);
      return;
    }
    if (new Set(cleanedItems).size !== cleanedItems.length) {
      setErrorMsg("同じ名前の選択肢が重複しています。別の言葉にしてください。");
      return;
    }

    setSubmitting(true);
    setErrorMsg("");

    try {
      const roomRef = doc(db, COLLECTION_NAME, activeRoomId);
      const shuffled = shuffleArray(cleanedItems);

      await updateDoc(roomRef, {
        status: "guessing",
        mode,
        topic: trimmedTopic,
        correctRanking: cleanedItems,
        shuffledOptions: shuffled,
        guesses: {},
      });
    } catch (err) {
      console.error(err);
      setErrorMsg("問題の公開に失敗しました。");
    } finally {
      setSubmitting(false);
    }
  };

  // プレイヤーが予想ランキングを送信（軽量化：手元データのみで完結＆最小書き込み）
  const handleSubmitGuess = async () => {
    if (!activeRoomId || !roomData || submitting) return;
    setSubmitting(true);
    setErrorMsg("");

    try {
      const roomRef = doc(db, COLLECTION_NAME, activeRoomId);
      const currentGuesses = { ...(roomData.guesses || {}), [sessionId]: guessItems };

      const playerOrder: string[] = roomData.playerOrder || Object.keys(roomData.players || {});
      const guessers = playerOrder.filter((id) => id !== roomData.currentHostId);
      const allAnswered =
        guessers.length > 0 && guessers.every((id) => Array.isArray(currentGuesses[id]));

      if (allAnswered) {
        // 全員回答完了：累計スコアのみ更新して一気に結果画面へ切り替える（明細はローカル計算で高速化）
        const updatedPlayers = { ...roomData.players };
        guessers.forEach((pid) => {
          const res = calculatePlayerRoundScore(roomData.correctRanking, currentGuesses[pid]);
          if (updatedPlayers[pid]) {
            updatedPlayers[pid] = {
              ...updatedPlayers[pid],
              score: (updatedPlayers[pid].score || 0) + res.roundScore,
            };
          }
        });

        await updateDoc(roomRef, {
          guesses: currentGuesses,
          players: updatedPlayers,
          status: "revealing",
        });
      } else {
        // 他の人の回答待ち
        await updateDoc(roomRef, {
          [`guesses.${sessionId}`]: guessItems,
        });
      }
    } catch (err) {
      console.error(err);
      setErrorMsg("回答の送信に失敗しました。");
    } finally {
      setSubmitting(false);
    }
  };

  // 主催が強制的に締め切って答え合わせへ進む（未回答者がいる場合用）
  const handleForceReveal = async () => {
    if (!activeRoomId || !roomData || submitting) return;
    setSubmitting(true);
    try {
      const roomRef = doc(db, COLLECTION_NAME, activeRoomId);
      const currentGuesses = roomData.guesses || {};
      const playerOrder: string[] = roomData.playerOrder || Object.keys(roomData.players || {});
      const guessers = playerOrder.filter((id) => id !== roomData.currentHostId);

      const updatedPlayers = { ...roomData.players };
      guessers.forEach((pid) => {
        if (Array.isArray(currentGuesses[pid])) {
          const res = calculatePlayerRoundScore(roomData.correctRanking, currentGuesses[pid]);
          if (updatedPlayers[pid]) {
            updatedPlayers[pid] = {
              ...updatedPlayers[pid],
              score: (updatedPlayers[pid].score || 0) + res.roundScore,
            };
          }
        }
      });

      await updateDoc(roomRef, {
        players: updatedPlayers,
        status: "revealing",
      });
    } catch (err) {
      console.error(err);
      setErrorMsg("結果発表への移行に失敗しました。");
    } finally {
      setSubmitting(false);
    }
  };

  // 次の出題者へ交代、または全員終了なら最終結果へ
  const handleNextRound = async () => {
    if (!activeRoomId || !roomData || submitting) return;
    setSubmitting(true);
    try {
      const roomRef = doc(db, COLLECTION_NAME, activeRoomId);
      const playerOrder: string[] = roomData.playerOrder || Object.keys(roomData.players || {});
      const nextIndex = (roomData.currentRoundIndex || 0) + 1;

      if (nextIndex >= playerOrder.length) {
        await updateDoc(roomRef, {
          status: "game_over",
        });
      } else {
        const nextHostId = playerOrder[nextIndex];
        setTopicInput("");
        setItemsInput(Array(mode).fill(""));
        await updateDoc(roomRef, {
          status: "creating",
          currentRoundIndex: nextIndex,
          currentHostId: nextHostId,
          topic: "",
          correctRanking: [],
          shuffledOptions: [],
          guesses: {},
        });
      }
    } catch (err) {
      console.error(err);
      setErrorMsg("次のラウンドへの進行に失敗しました。");
    } finally {
      setSubmitting(false);
    }
  };

  // 同じメンバーでもう1周遊ぶ
  const handleRestartGame = async () => {
    if (!activeRoomId || !roomData || submitting) return;
    setSubmitting(true);
    try {
      const roomRef = doc(db, COLLECTION_NAME, activeRoomId);
      const playerOrder: string[] = roomData.playerOrder || Object.keys(roomData.players || {});
      const resetPlayers: Record<string, any> = {};

      Object.entries(roomData.players || {}).forEach(([pid, p]: [string, any]) => {
        resetPlayers[pid] = { ...p, score: 0 };
      });

      setTopicInput("");
      setItemsInput(Array(mode).fill(""));

      await updateDoc(roomRef, {
        status: "creating",
        currentRoundIndex: 0,
        currentHostId: playerOrder[0],
        players: resetPlayers,
        topic: "",
        correctRanking: [],
        shuffledOptions: [],
        guesses: {},
      });
    } catch (err) {
      console.error(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyRoomId = () => {
    if (!activeRoomId) return;
    navigator.clipboard.writeText(activeRoomId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleLeaveRoom = () => {
    setActiveRoomId(null);
    setRoomData(null);
    setErrorMsg("");
  };

  // 結果画面用の採点データを各自のスマホ内で瞬時にメモ化計算（再描画・通信ゼロ）
  const roundResultsMap = useMemo(() => {
    if (
      !roomData ||
      roomData.status !== "revealing" ||
      !Array.isArray(roomData.correctRanking) ||
      roomData.correctRanking.length === 0
    ) {
      return {};
    }
    const map: Record<string, ReturnType<typeof calculatePlayerRoundScore>> = {};
    const guesses = roomData.guesses || {};
    Object.entries(guesses).forEach(([pid, guessList]) => {
      if (Array.isArray(guessList)) {
        map[pid] = calculatePlayerRoundScore(roomData.correctRanking, guessList);
      }
    });
    return map;
  }, [roomData?.status, roomData?.correctRanking, roomData?.guesses]);

  // メンバー一覧とランキング計算
  const playerOrder: string[] = roomData?.playerOrder || [];
  const playersMap = roomData?.players || {};
  const orderedPlayers = playerOrder.map((id) => playersMap[id]).filter(Boolean);
  const leaderboard = [...orderedPlayers].sort((a, b) => (b.score || 0) - (a.score || 0));

  const isHost = roomData?.currentHostId === sessionId;
  const currentHostName = playersMap[roomData?.currentHostId]?.name || "出題者";
  const hasSubmittedGuess = Boolean(roomData?.guesses?.[sessionId]);
  const guessersList = orderedPlayers.filter((p) => p.id !== roomData?.currentHostId);
  const answeredCount = guessersList.filter((p) => Boolean(roomData?.guesses?.[p.id])).length;

  // ==========================================
  // 画面レンダリング
  // ==========================================
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-fuchsia-500 selection:text-white">
      {/* ヘッダー */}
      <header className="border-b border-slate-800 bg-slate-900 sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-fuchsia-500 to-indigo-600 flex items-center justify-center shadow-md shadow-fuchsia-500/20">
              <Trophy className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="font-black text-lg tracking-tight bg-gradient-to-r from-white to-slate-300 bg-clip-text text-transparent">
                My Tier
              </h1>
              {roomData && (
                <p className="text-[11px] text-slate-400 leading-none">
                  第 {(roomData.currentRoundIndex || 0) + 1} / {orderedPlayers.length} 問目・
                  {roomData.mode}択
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowRules(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition"
            >
              <HelpCircle className="w-4 h-4 text-fuchsia-400" />
              <span>ルール</span>
            </button>

            {roomData && (
              <button
                onClick={handleLeaveRoom}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-rose-950 text-xs font-bold text-slate-300 hover:text-rose-300 border border-slate-700/60 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>退出</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* エラー通知バナー */}
      {errorMsg && (
        <div className="max-w-4xl mx-auto px-4 pt-4">
          <div className="bg-rose-950 border border-rose-700 text-rose-200 px-4 py-3 rounded-xl flex items-center justify-between text-sm">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              onClick={() => setErrorMsg("")}
              className="text-xs text-rose-300 hover:text-white underline ml-4"
            >
              閉じる
            </button>
          </div>
        </div>
      )}

      <main className="max-w-4xl mx-auto px-4 py-6 sm:py-10">
        {/* ==========================================
            1. ロビー画面（部屋作成・参加）
           ========================================== */}
        {!roomData && (
          <div className="max-w-xl mx-auto space-y-8">
            <div className="text-center space-y-3">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-fuchsia-950 border border-fuchsia-700/60 text-fuchsia-300 text-xs font-bold">
                <Flame className="w-3.5 h-3.5" />
                <span>オンライン価値観推理パーティゲーム</span>
              </div>
              <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
                My Tier
              </h2>
              <p className="text-slate-400 text-sm leading-relaxed">
                主催が作った「好きなものランキング」をみんなで推理！
                <br />
                ただし
                <span className="text-rose-400 font-bold">「絶対最下位（地雷枠）」</span>
                を1位に置くと <span className="text-rose-400 font-bold">-5点</span> の大減点！
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6 shadow-xl">
              {/* ニックネーム入力 */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                  あなたのニックネーム
                </label>
                <input
                  type="text"
                  maxLength={12}
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="例：たろう"
                  className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-fuchsia-500 focus:outline-none text-white font-bold placeholder:text-slate-600"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4 pt-2">
                {/* 部屋を作る */}
                <div className="p-4 rounded-xl bg-gradient-to-b from-fuchsia-950/60 to-slate-950 border border-fuchsia-800/50 flex flex-col justify-between space-y-4">
                  <div className="space-y-1">
                    <div className="w-8 h-8 rounded-lg bg-fuchsia-600/30 flex items-center justify-center text-fuchsia-400 mb-2">
                      <Crown className="w-4 h-4" />
                    </div>
                    <h3 className="font-bold text-white">新しく部屋を作る</h3>
                    <p className="text-xs text-slate-400">
                      ルームIDを発行して友達を招待します（1人1問ずつ交代）
                    </p>
                  </div>
                  <button
                    onClick={handleCreateRoom}
                    disabled={loading || !userReady}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-fuchsia-600 to-indigo-600 hover:from-fuchsia-500 hover:to-indigo-500 disabled:opacity-50 text-white font-bold text-sm shadow-lg shadow-fuchsia-600/20 transition cursor-pointer"
                  >
                    {loading ? "作成中..." : "部屋を作成する"}
                  </button>
                </div>

                {/* 部屋に入る */}
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <div className="w-8 h-8 rounded-lg bg-cyan-600/20 flex items-center justify-center text-cyan-400 mb-2">
                      <Users className="w-4 h-4" />
                    </div>
                    <h3 className="font-bold text-white">部屋に参加する</h3>
                    <input
                      type="text"
                      maxLength={8}
                      value={joinRoomId}
                      onChange={(e) => setJoinRoomId(e.target.value.toUpperCase())}
                      placeholder="ルームID（例: AB12CD）"
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 focus:border-cyan-500 focus:outline-none text-center font-mono font-bold tracking-widest text-white placeholder:text-slate-600 placeholder:font-sans placeholder:tracking-normal text-sm"
                    />
                  </div>
                  <button
                    onClick={handleJoinRoom}
                    disabled={loading || !userReady}
                    className="w-full py-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-bold text-sm transition cursor-pointer"
                  >
                    {loading ? "参加中..." : "部屋に入る"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==========================================
            2. ゲーム進行中の共通ヘッダー情報バー
           ========================================== */}
        {roomData && roomData.status !== "game_over" && (
          <div className="space-y-6">
            {/* 出題者＆進行バナー */}
            <div className="rounded-2xl bg-gradient-to-r from-indigo-950 via-fuchsia-950/70 to-slate-900 border border-fuchsia-700/40 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="px-3 py-1 rounded-full bg-fuchsia-600/30 border border-fuchsia-500/40 text-fuchsia-200 text-xs font-black">
                  第 {(roomData.currentRoundIndex || 0) + 1} / {orderedPlayers.length} 問目
                </span>
                <div>
                  <p className="text-[11px] text-slate-400">今回の出題者（主催）</p>
                  <p className="font-black text-base text-white flex items-center gap-1.5">
                    <Crown className="w-4 h-4 text-amber-400" />
                    <span>{currentHostName}</span>
                    {isHost && (
                      <span className="text-xs font-bold text-cyan-300">（あなたの番です！）</span>
                    )}
                  </p>
                </div>
              </div>
              <div className="text-xs text-slate-300 bg-slate-950/70 px-3 py-1.5 rounded-lg border border-slate-800">
                1人1問ずつ出題 → 全員完了で最終結果発表
              </div>
            </div>

            {/* ルームID＆参加メンバー順番バー */}
            <div className="grid sm:grid-cols-3 gap-4">
              {/* ルームIDカード */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between">
                <span className="text-[11px] font-bold text-slate-400">
                  ROOM ID（友達に共有）
                </span>
                <div className="flex items-center justify-between my-2">
                  <span className="font-mono text-2xl font-black tracking-widest text-cyan-400">
                    {roomData.roomId}
                  </span>
                  <button
                    onClick={handleCopyRoomId}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400">完了</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>コピー</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-400 pt-1 border-t border-slate-800/80">
                  <span>現在の進行</span>
                  <span className="font-bold text-white">
                    第 {(roomData.currentRoundIndex || 0) + 1} / {orderedPlayers.length} 問
                  </span>
                </div>
              </div>

              {/* 参加メンバー＆出題順リスト */}
              <div className="sm:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-fuchsia-400" />
                    <span>参加メンバー＆出題順（{orderedPlayers.length}人）</span>
                  </span>
                  <span className="text-[11px] text-amber-400 font-bold">累計スコア表示中</span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {orderedPlayers.map((p, idx) => {
                    const isCurrentHost = p.id === roomData.currentHostId;
                    const isDone = idx < (roomData.currentRoundIndex || 0);
                    return (
                      <div
                        key={p.id}
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs ${
                          isCurrentHost
                            ? "bg-amber-950/60 border-amber-500/60 text-amber-100"
                            : "bg-slate-950 border-slate-800 text-slate-300"
                        }`}
                      >
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-bold text-slate-400">
                          {idx + 1}番目
                        </span>
                        {isCurrentHost && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold flex items-center gap-0.5">
                            <Crown className="w-3 h-3" /> 出題中
                          </span>
                        )}
                        {isDone && (
                          <span className="text-[10px] text-emerald-400 font-bold">済</span>
                        )}
                        <span className="font-bold">{p.name}</span>
                        {p.id === sessionId && (
                          <span className="text-[10px] text-cyan-400">(あなた)</span>
                        )}
                        <span className="ml-1 px-2 py-0.5 rounded-full bg-slate-800 font-mono font-black text-amber-400">
                          {p.score || 0}pt
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* ==========================================
                3A. フェーズ1：主催の問題作成画面
               ========================================== */}
            {roomData.status === "creating" && (
              <>
                {isHost ? (
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-6 shadow-xl">
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
                      <div>
                        <h2 className="text-lg font-black text-white flex items-center gap-2">
                          <Crown className="w-5 h-5 text-amber-400" />
                          <span>今回のランキングを作成する</span>
                        </h2>
                        <p className="text-xs text-slate-400 mt-0.5">
                          上から「1位」〜「最下位」の順になるように選択肢を入力・並べ替えてください
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {/* TOP5 / TOP7 切り替え */}
                        <div className="flex rounded-xl bg-slate-950 p-1 border border-slate-800">
                          {[5, 7].map((m) => (
                            <button
                              key={m}
                              onClick={() => handleModeChange(m as 5 | 7)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer ${
                                mode === m
                                  ? "bg-fuchsia-600 text-white shadow"
                                  : "text-slate-400 hover:text-white"
                              }`}
                            >
                              TOP {m}
                            </button>
                          ))}
                        </div>

                        <button
                          onClick={handleFillSample}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition cursor-pointer"
                        >
                          <Shuffle className="w-3.5 h-3.5 text-cyan-400" />
                          <span>サンプル入力</span>
                        </button>
                      </div>
                    </div>

                    {/* お題入力 */}
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-slate-300">
                        お題（ランキングのテーマ）
                      </label>
                      <input
                        type="text"
                        value={topicInput}
                        onChange={(e) => setTopicInput(e.target.value)}
                        placeholder="例：好きなコンビニスイーツランキング！（最下位は絶対買わない物）"
                        className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-fuchsia-500 focus:outline-none text-white font-bold placeholder:text-slate-600"
                      />
                    </div>

                    {/* 正解ランキング入力リスト */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-300">
                          あなたの正解ランキング（矢印ボタンで順位変更）
                        </label>
                        <span className="text-[11px] font-bold text-rose-400 flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>{mode}位 ＝ 絶対最下位（地雷枠）</span>
                        </span>
                      </div>

                      <div className="space-y-2">
                        {itemsInput.map((val, idx) => {
                          const isMineSlot = idx === mode - 1;
                          return (
                            <div
                              key={idx}
                              className={`flex items-center gap-2 p-2 rounded-xl border transition ${
                                isMineSlot
                                  ? "bg-rose-950/40 border-rose-600/60"
                                  : "bg-slate-950 border-slate-800"
                              }`}
                            >
                              <div
                                className={`w-9 h-9 rounded-lg flex items-center justify-center font-black text-sm shrink-0 ${
                                  idx === 0
                                    ? "bg-amber-500 text-slate-950"
                                    : idx === 1
                                    ? "bg-slate-300 text-slate-900"
                                    : idx === 2
                                    ? "bg-amber-700 text-white"
                                    : isMineSlot
                                    ? "bg-rose-600 text-white"
                                    : "bg-slate-800 text-slate-300"
                                }`}
                              >
                                {idx + 1}位
                              </div>

                              <input
                                type="text"
                                value={val}
                                onChange={(e) => {
                                  const next = [...itemsInput];
                                  next[idx] = e.target.value;
                                  setItemsInput(next);
                                }}
                                placeholder={
                                  isMineSlot
                                    ? `【絶対最下位・地雷枠】一番ありえない回答を入力`
                                    : `${idx + 1}位の回答を入力`
                                }
                                className="flex-1 bg-transparent px-2 py-1.5 text-sm font-bold text-white focus:outline-none placeholder:text-slate-600"
                              />

                              {isMineSlot && (
                                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-600/20 border border-rose-500/40 text-rose-300 text-[10px] font-black shrink-0">
                                  <Flame className="w-3 h-3" /> 地雷枠
                                </span>
                              )}

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => setItemsInput(moveItem(itemsInput, idx, idx - 1))}
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-300"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === itemsInput.length - 1}
                                  onClick={() => setItemsInput(moveItem(itemsInput, idx, idx + 1))}
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-300"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-2">
                      {orderedPlayers.length < 2 && (
                        <p className="text-xs text-amber-400 mb-3 text-center">
                          ※現在あなた1人だけです。友達がルームID「{roomData.roomId}」で参加してから出題してください。
                        </p>
                      )}
                      <button
                        onClick={handlePublishQuestion}
                        disabled={submitting || orderedPlayers.length < 2}
                        className="w-full py-4 rounded-xl bg-gradient-to-r from-fuchsia-600 to-indigo-600 hover:from-fuchsia-500 hover:to-indigo-500 disabled:opacity-40 text-white font-black text-base shadow-lg shadow-fuchsia-600/20 flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        <Play className="w-5 h-5" />
                        <span>このランキングで出題スタート！</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  /* プレイヤー側の待機画面 */
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center space-y-4">
                    <div className="w-14 h-14 rounded-2xl bg-fuchsia-950 border border-fuchsia-700/50 flex items-center justify-center mx-auto animate-pulse">
                      <Crown className="w-7 h-7 text-fuchsia-400" />
                    </div>
                    <h2 className="text-xl font-black text-white">
                      {currentHostName} さんがお題とランキングを作成中...
                    </h2>
                    <p className="text-sm text-slate-400 max-w-md mx-auto">
                      出題が完了すると自動的に予想画面に切り替わります。どんな「地雷枠（最下位）」が仕込まれているか推理しながらお待ちください！
                    </p>
                  </div>
                )}
              </>
            )}

            {/* ==========================================
                3B. フェーズ2：予想・並べ替え画面
               ========================================== */}
            {roomData.status === "guessing" && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-6 shadow-xl">
                <div className="border-b border-slate-800 pb-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-fuchsia-400">
                      {currentHostName} さんからの出題（TOP {roomData.mode}）
                    </span>
                    <span className="text-xs font-bold text-slate-300 bg-slate-950 px-3 py-1 rounded-full border border-slate-800">
                      回答済み：{answeredCount} / {guessersList.length} 人
                    </span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-black text-white">
                    Q. {roomData.topic}
                  </h2>
                </div>

                {isHost ? (
                  /* 主催側の待機・回答状況モニタ */
                  <div className="space-y-6 py-4">
                    <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                      <p className="text-xs font-bold text-slate-400">あなたが設定した正解順位</p>
                      <div className="space-y-1.5">
                        {roomData.correctRanking?.map((item: string, idx: number) => {
                          const isMine = idx === roomData.mode - 1;
                          return (
                            <div
                              key={idx}
                              className={`flex items-center justify-between px-3 py-2 rounded-lg text-sm font-bold ${
                                isMine
                                  ? "bg-rose-950/60 border border-rose-700/50 text-rose-200"
                                  : "bg-slate-900 text-slate-200"
                              }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <span className="text-xs font-black text-slate-400 w-7">
                                  {idx + 1}位
                                </span>
                                <span>{item}</span>
                              </div>
                              {isMine && (
                                <span className="text-[10px] font-black px-2 py-0.5 rounded bg-rose-600 text-white">
                                  絶対最下位（地雷）
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-bold text-slate-300">プレイヤーの回答状況</p>
                      <div className="grid sm:grid-cols-2 gap-2">
                        {guessersList.map((p) => {
                          const done = Boolean(roomData.guesses?.[p.id]);
                          return (
                            <div
                              key={p.id}
                              className="flex items-center justify-between px-4 py-3 rounded-xl bg-slate-950 border border-slate-800"
                            >
                              <span className="font-bold text-sm">{p.name}</span>
                              {done ? (
                                <span className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                                  <CheckCircle2 className="w-4 h-4" /> 回答完了
                                </span>
                              ) : (
                                <span className="text-xs text-amber-400 animate-pulse">
                                  推理中...
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-2 flex justify-end">
                      <button
                        onClick={handleForceReveal}
                        disabled={submitting || answeredCount === 0}
                        className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-bold text-slate-200 transition cursor-pointer"
                      >
                        回答済みのメンバーだけで締め切って答え合わせへ
                      </button>
                    </div>
                  </div>
                ) : hasSubmittedGuess ? (
                  /* 回答送信済みのプレイヤー待機画面 */
                  <div className="py-8 text-center space-y-4">
                    <div className="w-12 h-12 rounded-full bg-emerald-950 border border-emerald-600/50 flex items-center justify-center mx-auto">
                      <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                    </div>
                    <h3 className="text-lg font-black text-white">予想を送信しました！</h3>
                    <p className="text-xs text-slate-400">
                      全員の回答が揃うと自動的に答え合わせ画面へ進みます（{answeredCount} /{" "}
                      {guessersList.length} 人完了）
                    </p>
                  </div>
                ) : (
                  /* プレイヤーの並べ替え操作UI */
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-300 font-bold">
                        {currentHostName} さんの順位を予想して並べ替えてください
                      </span>
                      <span className="text-rose-400 font-bold">
                        ※地雷枠を1位に置くと -5点！最下位（{roomData.mode}位）へ！
                      </span>
                    </div>

                    <div className="space-y-2">
                      {guessItems.map((item, idx) => {
                        const isBottom = idx === guessItems.length - 1;
                        return (
                          <div
                            key={item}
                            draggable
                            onDragStart={() => setDraggedIdx(idx)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={() => {
                              if (draggedIdx !== null && draggedIdx !== idx) {
                                setGuessItems(moveItem(guessItems, draggedIdx, idx));
                              }
                              setDraggedIdx(null);
                            }}
                            className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition select-none cursor-grab active:cursor-grabbing ${
                              isBottom
                                ? "bg-rose-950/35 border-rose-700/60"
                                : "bg-slate-950 border-slate-800 hover:border-slate-700"
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`w-9 h-9 rounded-lg flex items-center justify-center font-black text-sm shrink-0 ${
                                  idx === 0
                                    ? "bg-amber-500 text-slate-950"
                                    : idx === 1
                                    ? "bg-slate-300 text-slate-900"
                                    : idx === 2
                                    ? "bg-amber-700 text-white"
                                    : isBottom
                                    ? "bg-rose-600 text-white"
                                    : "bg-slate-800 text-slate-300"
                                }`}
                              >
                                {idx + 1}位
                              </div>
                              <span className="font-bold text-sm sm:text-base text-white truncate">
                                {item}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {isBottom && (
                                <span className="hidden sm:inline-block text-[10px] font-bold text-rose-300 bg-rose-950 px-2 py-0.5 rounded border border-rose-700/50 mr-1">
                                  地雷予想枠
                                </span>
                              )}
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => setGuessItems(moveItem(guessItems, idx, idx - 1))}
                                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-200"
                              >
                                <ArrowUp className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === guessItems.length - 1}
                                onClick={() => setGuessItems(moveItem(guessItems, idx, idx + 1))}
                                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-200"
                              >
                                <ArrowDown className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <button
                      onClick={handleSubmitGuess}
                      disabled={submitting}
                      className="w-full py-4 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 disabled:opacity-50 text-white font-black text-base shadow-lg shadow-cyan-600/20 flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      <Send className="w-5 h-5" />
                      <span>{submitting ? "送信中..." : "この予想で決定する！"}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ==========================================
                3C. フェーズ3：答え合わせ・結果発表画面（軽量高速描画）
               ========================================== */}
            {roomData.status === "revealing" && (
              <div className="space-y-6">
                {/* 正解ランキング発表カード */}
                <div className="bg-slate-900 border border-fuchsia-700/40 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xl">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div>
                      <span className="text-xs font-bold text-fuchsia-400">
                        {currentHostName} さんの正解ランキング発表！
                      </span>
                      <h2 className="text-lg sm:text-xl font-black text-white mt-0.5">
                        Q. {roomData.topic}
                      </h2>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-2">
                    {roomData.correctRanking?.map((item: string, idx: number) => {
                      const isMine = idx === roomData.mode - 1;
                      return (
                        <div
                          key={idx}
                          className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border font-bold text-sm ${
                            isMine
                              ? "bg-rose-950/60 border-rose-500/60 text-rose-100"
                              : idx === 0
                              ? "bg-amber-950/40 border-amber-500/40 text-amber-100"
                              : "bg-slate-950 border-slate-800 text-slate-200"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black shrink-0 ${
                                isMine
                                  ? "bg-rose-600 text-white"
                                  : idx === 0
                                  ? "bg-amber-500 text-slate-950"
                                  : "bg-slate-800 text-slate-300"
                              }`}
                            >
                              {idx + 1}位
                            </span>
                            <span className="truncate">{item}</span>
                          </div>
                          {isMine && (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded bg-rose-600 text-white shrink-0 ml-2">
                              絶対最下位
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 各プレイヤーの採点結果 */}
                <div className="grid md:grid-cols-2 gap-4">
                  {guessersList.map((p) => {
                    const res = roundResultsMap[p.id];
                    if (!res) {
                      return (
                        <div
                          key={p.id}
                          className="bg-slate-900 border border-slate-800 rounded-2xl p-5 text-slate-400 text-sm"
                        >
                          {p.name} さんは未回答でした（0pt）
                        </div>
                      );
                    }

                    return (
                      <div
                        key={p.id}
                        className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4"
                      >
                        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                          <div>
                            <p className="font-black text-base text-white">{p.name}</p>
                            <p className="text-[11px] text-slate-400">
                              累計スコア：{p.score || 0} pt
                            </p>
                          </div>
                          <div
                            className={`px-3.5 py-1.5 rounded-xl font-mono font-black text-lg ${
                              res.roundScore > 0
                                ? "bg-emerald-950 text-emerald-400 border border-emerald-700/50"
                                : res.roundScore < 0
                                ? "bg-rose-950 text-rose-400 border border-rose-700/50"
                                : "bg-slate-800 text-slate-300"
                            }`}
                          >
                            {res.roundScore > 0 ? `+${res.roundScore}` : res.roundScore} pt
                          </div>
                        </div>

                        {/* 内訳バッジ */}
                        <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                          {res.isPerfect && (
                            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                              完全一致ボーナス +10pt
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800">
                            ピタリ {res.exactCount}個 (+{res.exactCount * 2}pt)
                          </span>
                          <span className="px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800">
                            ニアピン {res.nearCount}個 (+{res.nearCount}pt)
                          </span>
                          {res.minePenalty < 0 && (
                            <span className="px-2 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-700">
                              地雷爆発（{res.mineGuessRank}位予想） {res.minePenalty}pt
                            </span>
                          )}
                        </div>

                        {/* 個別の予想照合リスト */}
                        <div className="space-y-1.5">
                          {res.details.map((d) => (
                            <div
                              key={d.guessRank}
                              className={`flex items-center justify-between px-3 py-1.5 rounded-lg text-xs ${
                                d.status === "mine_boom"
                                  ? "bg-rose-950/70 border border-rose-600/60 text-rose-200"
                                  : d.status === "exact" || d.status === "mine_safe"
                                  ? "bg-emerald-950/50 border border-emerald-700/40 text-emerald-200"
                                  : d.status === "near"
                                  ? "bg-cyan-950/40 border border-cyan-800/40 text-cyan-200"
                                  : "bg-slate-950 text-slate-400"
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-black w-7 shrink-0">{d.guessRank}位</span>
                                <span className="truncate font-bold">{d.item}</span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0 ml-2">
                                <span className="text-[10px] opacity-80">
                                  (正解:{d.actualRank}位)
                                </span>
                                <span className="font-mono font-black">
                                  {d.points > 0 ? `+${d.points}` : d.points === 0 ? "0" : d.points}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* 次の問題へ進むボタン（主催のみ操作可能） */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                  <p className="text-xs text-slate-400">
                    {(roomData.currentRoundIndex || 0) + 1 >= orderedPlayers.length
                      ? "全員の出題が終了しました！最終結果発表へ進めます。"
                      : `次は「${
                          playersMap[playerOrder[(roomData.currentRoundIndex || 0) + 1]]?.name ||
                          "次のプレイヤー"
                        }」さんが出題者になります。`}
                  </p>

                  {isHost ? (
                    <button
                      onClick={handleNextRound}
                      disabled={submitting}
                      className="px-6 py-3 rounded-xl bg-gradient-to-r from-fuchsia-600 to-indigo-600 hover:from-fuchsia-500 hover:to-indigo-500 text-white font-black text-sm shadow-lg flex items-center gap-2 transition cursor-pointer"
                    >
                      <span>
                        {(roomData.currentRoundIndex || 0) + 1 >= orderedPlayers.length
                          ? "最終結果を発表する！"
                          : "次の出題者へ交代する"}
                      </span>
                    </button>
                  ) : (
                    <span className="text-xs font-bold text-amber-400 animate-pulse">
                      {currentHostName} さんが次へ進めるのを待っています...
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==========================================
            4. 最終結果発表・表彰台画面（game_over）
           ========================================== */}
        {roomData && roomData.status === "game_over" && (
          <div className="max-w-2xl mx-auto space-y-8">
            <div className="text-center space-y-3">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-950 border border-amber-600/50 text-amber-300 text-xs font-black">
                <Sparkles className="w-3.5 h-3.5" />
                <span>ALL ROUNDS COMPLETED!</span>
              </div>
              <h2 className="text-3xl sm:text-4xl font-black text-white">最終結果発表！</h2>
              <p className="text-sm text-slate-400">
                全員が1問ずつ出題し終えました。一番みんなの価値観を理解していた優勝者は…
              </p>
            </div>

            {/* 優勝者ハイライト */}
            {leaderboard.length > 0 && (
              <div className="rounded-3xl bg-gradient-to-b from-amber-500/20 via-slate-900 to-slate-900 border-2 border-amber-400/60 p-6 sm:p-8 text-center space-y-3 shadow-2xl shadow-amber-500/10">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center mx-auto shadow-lg">
                  <Crown className="w-9 h-9 text-slate-950" />
                </div>
                <p className="text-xs font-black text-amber-300 tracking-widest uppercase">
                  CHAMPION
                </p>
                <h3 className="text-3xl font-black text-white">{leaderboard[0].name}</h3>
                <p className="font-mono text-2xl font-black text-amber-400">
                  {leaderboard[0].score || 0} pt
                </p>
              </div>
            )}

            {/* 総合順位表 */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h4 className="text-xs font-bold text-slate-400 flex items-center gap-1.5">
                <Award className="w-4 h-4 text-fuchsia-400" />
                <span>総合ランキング</span>
              </h4>
              <div className="space-y-2">
                {leaderboard.map((p, idx) => (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between px-4 py-3 rounded-xl border ${
                      idx === 0
                        ? "bg-amber-950/40 border-amber-500/50 text-white"
                        : "bg-slate-950 border-slate-800 text-slate-200"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-sm ${
                          idx === 0
                            ? "bg-amber-400 text-slate-950"
                            : idx === 1
                            ? "bg-slate-300 text-slate-900"
                            : idx === 2
                            ? "bg-amber-700 text-white"
                            : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        {idx + 1}位
                      </span>
                      <span className="font-black text-base">{p.name}</span>
                      {p.id === sessionId && (
                        <span className="text-xs text-cyan-400 font-bold">(あなた)</span>
                      )}
                    </div>
                    <span className="font-mono font-black text-lg text-amber-400">
                      {p.score || 0} pt
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-center">
              <button
                onClick={handleRestartGame}
                disabled={submitting}
                className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-indigo-600 hover:from-fuchsia-500 hover:to-indigo-500 text-white font-black text-sm flex items-center gap-2 shadow-lg transition cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>同じメンバーでもう1周遊ぶ</span>
              </button>
            </div>
          </div>
        )}
      </main>

      {/* ==========================================
          ルール説明モーダル
         ========================================== */}
      {showRules && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-black text-lg text-white flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-fuchsia-400" />
                <span>My Tier ルール＆採点表</span>
              </h3>
              <button
                onClick={() => setShowRules(false)}
                className="text-slate-400 hover:text-white text-sm font-bold"
              >
                閉じる
              </button>
            </div>

            <div className="space-y-4 text-xs sm:text-sm text-slate-300 leading-relaxed">
              <div>
                <p className="font-bold text-white mb-1">1. ゲームの流れ（1人1問交代制）</p>
                <p>
                  参加者が順番に出題者（主催）になり、お題とTOP5（またはTOP7）の正解順位を作成します。他のプレイヤーは出題者の好みを推理して並べ替えます。全員が1問ずつ出題したら終了です。
                </p>
              </div>

              <div>
                <p className="font-bold text-white mb-1">2. 採点ルール</p>
                <ul className="space-y-1 bg-slate-950 p-3 rounded-xl border border-slate-800">
                  <li>
                    ・<span className="text-emerald-400 font-bold">ピタリ賞（+2点）</span>
                    ：正解と同じ順位に置いた項目ごと
                  </li>
                  <li>
                    ・<span className="text-cyan-400 font-bold">ニアピン賞（+1点）</span>
                    ：正解と1つだけズレていた項目ごと
                  </li>
                  <li>
                    ・<span className="text-amber-400 font-bold">完全一致ボーナス（+10点）</span>
                    ：すべての順位を完璧に当てた場合
                  </li>
                </ul>
              </div>

              <div>
                <p className="font-bold text-rose-400 mb-1">
                  3. 絶対最下位（地雷枠）の段階的ペナルティ
                </p>
                <p className="mb-1.5">
                  出題者が最下位に設定した「絶対最下位アイテム」を、最下位以外に予想してしまうと順位に応じて減点されます！
                </p>
                <div className="grid grid-cols-3 gap-1.5 bg-rose-950/40 p-2.5 rounded-xl border border-rose-800/50 text-center font-bold text-xs">
                  <div className="text-rose-300">1位予想：-5点</div>
                  <div className="text-rose-300">2位予想：-4点</div>
                  <div className="text-rose-300">3位予想：-3点</div>
                  <div className="text-rose-300">4位予想：-2点</div>
                  <div className="text-rose-300">5〜6位予想：-1点</div>
                  <div className="text-emerald-400">最下位予想：+2点</div>
                </div>
              </div>
            </div>

            <button
              onClick={() => setShowRules(false)}
              className="w-full py-3 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-bold text-sm transition"
            >
              OK！ゲームに戻る
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
