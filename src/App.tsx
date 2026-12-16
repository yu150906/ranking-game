import React, { useState, useEffect, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  updateDoc,
  onSnapshot,
} from 'firebase/firestore';
import {
  Trophy,
  Crown,
  Users,
  Sparkles,
  Copy,
  Check,
  ArrowUp,
  ArrowDown,
  GripVertical,
  Play,
  Send,
  RefreshCw,
  LogOut,
  HelpCircle,
  X,
  Shuffle,
  AlertTriangle,
  Award,
  Flame,
  ShieldAlert,
  CheckCircle2,
} from 'lucide-react';

// --- Firebase 初期化（あなたのプロジェクト設定） ---
const firebaseConfig = {
  apiKey: 'AIzaSyDPMaM0Nr4UG0TYJ__qJPeZf-m-bO2sAO0',
  authDomain: 'my-ranking-party.firebaseapp.com',
  projectId: 'my-ranking-party',
  storageBucket: 'my-ranking-party.firebasestorage.app',
  messagingSenderId: '166973264228',
  appId: '1:166973264228:web:e428dde1b2f3c14f7caa71',
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = 'my-ranking-party';

// --- ユーティリティ関数 ---
// 6桁の部屋ID生成（紛らわしい文字を除外）
const generateRoomCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

// 配列のシャッフル（主催の正解と完全に同じ並びにならないよう配慮）
const shuffleArray = (array) => {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr.length > 1 && arr.every((val, idx) => val === array[idx])) {
    [arr[0], arr[1]] = [arr[1], arr[0]];
  }
  return arr;
};

// お題サンプルプリセット（TOP5 / TOP7 両対応）
const SAMPLE_TOPICS = [
  {
    topic: '無人島に1つだけ持っていくなら？（最下位は絶対いらない物）',
    items7: [
      'サバイバルナイフ',
      '浄水器',
      'ライター',
      'テント',
      'スマホ（圏外）',
      '高級ブランドバッグ',
      '濡れた段ボール',
    ],
  },
  {
    topic: '好きなラーメンのトッピングランキング！（最下位は絶対NG）',
    items7: [
      '半熟煮卵',
      '炙りチャーシュー',
      'のり',
      'メンマ',
      'ねぎ増し',
      'コーンバター',
      'いちごジャム',
    ],
  },
  {
    topic: '恋人にされたら嬉しいサプライズ（最下位は冷める行動）',
    items7: [
      '手書きの手紙',
      '好物の手料理',
      'ペアルックのプレゼント',
      '夜景ドライブ',
      'フラッシュモブ',
      '自作のポエム朗読',
      '元カノ・元カレのアルバム贈呈',
    ],
  },
  {
    topic: '休日の理想の過ごし方（最下位は絶対やりたくないこと）',
    items7: [
      '昼まで二度寝',
      'カフェで読書',
      '映画を一気見',
      '温泉・サウナ',
      '部屋の徹底掃除',
      '満員電車でショッピング',
      '休日の早朝ボランティア草むしり',
    ],
  },
  {
    topic: '魔法が1つだけ使えるなら？（最下位は一番いらない能力）',
    items7: [
      '瞬間移動',
      '透明人間',
      '空を飛ぶ',
      '動物と話す',
      '時間を5分戻す',
      '指先からぬるま湯が出る',
      '半径1mの蚊を引き寄せる',
    ],
  },
];

// 採点ロジック（厳密実装：地雷アイテムの順位別ペナルティ対応）
const calculateScoreDetails = (correctList, guessList) => {
  const n = correctList.length;
  const mineItem = correctList[n - 1]; // 最下位（地雷）アイテム
  let totalScore = 0;
  let exactCount = 0;
  const itemResults = [];

  // 予想順位に応じた地雷ペナルティ計算（1位:-5, 2位:-4, 3位:-3, 4位:-2, 5〜6位:-1）
  const getMinePenalty = (guessIdx) => {
    const rank = guessIdx + 1;
    if (rank === 1) return -5;
    if (rank === 2) return -4;
    if (rank === 3) return -3;
    if (rank === 4) return -2;
    return -1; // 5位・6位（TOP7モード時）
  };

  guessList.forEach((item, guessIdx) => {
    const correctIdx = correctList.indexOf(item);
    let points = 0;
    let badge = 'miss'; // 'exact' | 'near' | 'mine' | 'miss'
    let label = 'ハズレ';

    if (item === mineItem) {
      if (guessIdx === n - 1) {
        // 最下位をピタリ的中！
        points = 2;
        badge = 'exact';
        label = 'ピタリ＆地雷回避 (+2)';
        exactCount++;
      } else {
        // 絶対最下位ペナルティ（予想順位に応じて -5 〜 -1点）
        points = getMinePenalty(guessIdx);
        badge = 'mine';
        label = `地雷誤爆(${guessIdx + 1}位予想): ${points}点`;
      }
    } else {
      if (guessIdx === correctIdx) {
        points = 2;
        badge = 'exact';
        label = 'ピタリ賞 (+2)';
        exactCount++;
      } else if (Math.abs(guessIdx - correctIdx) === 1) {
        points = 1;
        badge = 'near';
        label = `ニアピン 正解${correctIdx + 1}位 (+1)`;
      } else {
        points = 0;
        badge = 'miss';
        label = `ハズレ 正解${correctIdx + 1}位 (0)`;
      }
    }

    totalScore += points;
    itemResults.push({
      rank: guessIdx + 1,
      item,
      correctRank: correctIdx + 1,
      points,
      badge,
      label,
    });
  });

  const isPerfect = exactCount === n;
  if (isPerfect) {
    totalScore += 10;
  }

  return {
    totalScore,
    exactCount,
    isPerfect,
    itemResults,
  };
};

// --- メインアプリケーション ---
export default function App() {
  // 認証 & セッション一意プレイヤーID
  const [user, setUser] = useState(null);
  const [playerId] = useState(() => {
    try {
      const saved = sessionStorage.getItem('mrp_session_player_id');
      if (saved) return saved;
      const newId = 'player_' + Math.random().toString(36).substring(2, 10);
      sessionStorage.setItem('mrp_session_player_id', newId);
      return newId;
    } catch {
      return 'player_' + Math.random().toString(36).substring(2, 10);
    }
  });

  // 画面 & ルーム状態
  const [nickname, setNickname] = useState(() => {
    try {
      return sessionStorage.getItem('mrp_nickname') || '';
    } catch {
      return '';
    }
  });
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [currentRoomId, setCurrentRoomId] = useState('');
  const [roomData, setRoomData] = useState(null);
  const [loading, setLoading] = useState(false);

  // 通知トースト & ルールモーダル
  const [toast, setToast] = useState(null);
  const [showRulesModal, setShowRulesModal] = useState(false);

  // 主催者用フォームステート
  const [mode, setMode] = useState(5); // 5 or 7
  const [topicInput, setTopicInput] = useState('');
  const [hostItems, setHostItems] = useState(['', '', '', '', '']);
  const [draggedHostIdx, setDraggedHostIdx] = useState(null);

  // プレイヤー予想用ステート
  const [guessItems, setGuessItems] = useState([]);
  const [draggedGuessIdx, setDraggedGuessIdx] = useState(null);
  const [hasSubmittedGuess, setHasSubmittedGuess] = useState(false);
  const lastRoundRef = useRef(0);

  // トースト通知ヘルパー
  const showToast = (message, type = 'info') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev && prev.message === message ? null : prev));
    }, 3500);
  };

  // ニックネーム保存
  useEffect(() => {
    try {
      sessionStorage.setItem('mrp_nickname', nickname);
    } catch {
      // ignore
    }
  }, [nickname]);

  // Firebase Auth 初期化（匿名ログイン）
  useEffect(() => {
    const initAuth = async () => {
      try {
        await signInAnonymously(auth);
      } catch (err) {
        console.error('Auth error:', err);
        showToast(
          '認証エラーが発生しました。Firebaseで匿名認証が有効か確認してください。',
          'error'
        );
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
    return () => unsubscribe();
  }, []);

  // Firestore リアルタイム購読
  useEffect(() => {
    if (!user || !currentRoomId) return;

    const roomRef = doc(
      db,
      'artifacts',
      appId,
      'public',
      'data',
      'ranking_rooms',
      currentRoomId
    );
    const unsubscribe = onSnapshot(
      roomRef,
      (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          setRoomData(data);

          if (data.status === 'guessing') {
            const mySub = data.submissions?.[playerId];
            if (mySub && mySub.submitted) {
              setHasSubmittedGuess(true);
              setGuessItems(mySub.ranking || []);
            } else {
              setHasSubmittedGuess(false);
              if (
                lastRoundRef.current !== data.round ||
                guessItems.length !== data.shuffledItems?.length
              ) {
                setGuessItems(data.shuffledItems || []);
                lastRoundRef.current = data.round;
              }
            }
          } else if (data.status === 'lobby' || data.status === 'game_over') {
            setHasSubmittedGuess(false);
            setGuessItems([]);
          }
        } else {
          showToast('部屋が見つかりませんでした', 'error');
          setCurrentRoomId('');
          setRoomData(null);
        }
      },
      (err) => {
        console.error('Firestore snapshot error:', err);
        showToast('通信エラーが発生しました', 'error');
      }
    );

    return () => unsubscribe();
  }, [user, currentRoomId, playerId, guessItems.length]);

  // --- 部屋作成（主催として開始） ---
  const handleCreateRoom = async () => {
    if (!user) return showToast('接続準備中です。少しお待ちください', 'info');
    if (!nickname.trim())
      return showToast('ニックネームを入力してください', 'error');

    setLoading(true);
    try {
      const code = generateRoomCode();
      const roomRef = doc(
        db,
        'artifacts',
        appId,
        'public',
        'data',
        'ranking_rooms',
        code
      );

      const initialRoom = {
        roomId: code,
        hostId: playerId,
        playerOrder: [playerId],
        currentTurn: 1,
        status: 'lobby',
        round: 1,
        mode: 5,
        topic: '',
        correctRanking: [],
        shuffledItems: [],
        players: {
          [playerId]: {
            id: playerId,
            name: nickname.trim(),
            totalScore: 0,
            joinedAt: Date.now(),
          },
        },
        submissions: {},
        roundResults: {},
      };

      await setDoc(roomRef, initialRoom);
      setCurrentRoomId(code);
      showToast(`部屋「${code}」を作成しました！`, 'success');
    } catch (err) {
      console.error('Create room error:', err);
      showToast('部屋の作成に失敗しました', 'error');
    } finally {
      setLoading(false);
    }
  };

  // --- 部屋参加（プレイヤーとして参加） ---
  const handleJoinRoom = async () => {
    if (!user) return showToast('接続準備中です。少しお待ちください', 'info');
    if (!nickname.trim())
      return showToast('ニックネームを入力してください', 'error');
    const code = roomCodeInput.trim().toUpperCase();
    if (!code) return showToast('部屋IDを入力してください', 'error');

    setLoading(true);
    try {
      const roomRef = doc(
        db,
        'artifacts',
        appId,
        'public',
        'data',
        'ranking_rooms',
        code
      );
      const snap = await getDoc(roomRef);

      if (!snap.exists()) {
        showToast('指定された部屋IDが見つかりません', 'error');
        setLoading(false);
        return;
      }

      const data = snap.data();
      const existingPlayer = data.players?.[playerId];
      const currentOrder = Array.isArray(data.playerOrder)
        ? [...data.playerOrder]
        : Object.values(data.players || {})
            .sort((a, b) => a.joinedAt - b.joinedAt)
            .map((p) => p.id);

      if (!currentOrder.includes(playerId)) {
        currentOrder.push(playerId);
      }

      await updateDoc(roomRef, {
        playerOrder: currentOrder,
        [`players.${playerId}`]: {
          id: playerId,
          name: nickname.trim(),
          totalScore: existingPlayer ? existingPlayer.totalScore : 0,
          joinedAt: existingPlayer ? existingPlayer.joinedAt : Date.now(),
        },
      });

      setCurrentRoomId(code);
      showToast(`部屋「${code}」に参加しました！`, 'success');
    } catch (err) {
      console.error('Join room error:', err);
      showToast('部屋への参加に失敗しました', 'error');
    } finally {
      setLoading(false);
    }
  };

  // --- 主催：モード切り替え (TOP 5 / TOP 7) ---
  const handleModeChange = (newMode) => {
    setMode(newMode);
    setHostItems((prev) => {
      if (newMode === 5) {
        return prev.slice(0, 5);
      } else {
        const next = [...prev];
        while (next.length < 7) next.push('');
        return next;
      }
    });
  };

  // --- 主催：お題サンプル自動入力 ---
  const handleFillSample = () => {
    const sample =
      SAMPLE_TOPICS[Math.floor(Math.random() * SAMPLE_TOPICS.length)];
    setTopicInput(sample.topic);
    if (mode === 5) {
      setHostItems([
        sample.items7[0],
        sample.items7[1],
        sample.items7[2],
        sample.items7[3],
        sample.items7[6],
      ]);
    } else {
      setHostItems([...sample.items7]);
    }
    showToast(
      'サンプルお題を入力しました！好みに合わせて並べ替えてください',
      'info'
    );
  };

  // --- 主催：ゲーム開始（出題する） ---
  const handleStartGame = async () => {
    if (!roomData || roomData.hostId !== playerId) return;

    if (!topicInput.trim()) {
      return showToast('お題を入力してください', 'error');
    }
    const trimmedItems = hostItems.map((i) => i.trim());
    if (trimmedItems.some((i) => !i)) {
      return showToast(
        `すべての選択肢（${mode}個）を入力してください`,
        'error'
      );
    }
    const uniqueSet = new Set(trimmedItems);
    if (uniqueSet.size !== trimmedItems.length) {
      return showToast(
        '同じ名前の選択肢が重複しています。別々の内容にしてください',
        'error'
      );
    }

    setLoading(true);
    try {
      const roomRef = doc(
        db,
        'artifacts',
        appId,
        'public',
        'data',
        'ranking_rooms',
        currentRoomId
      );
      const shuffled = shuffleArray(trimmedItems);

      await updateDoc(roomRef, {
        status: 'guessing',
        mode,
        topic: topicInput.trim(),
        correctRanking: trimmedItems,
        shuffledItems: shuffled,
        submissions: {},
        roundResults: {},
      });
    } catch (err) {
      console.error('Start game error:', err);
      showToast('ゲームの開始に失敗しました', 'error');
    } finally {
      setLoading(false);
    }
  };

  // --- プレイヤー：予想ランキング提出 ---
  const handleSubmitGuess = async () => {
    if (!roomData || roomData.status !== 'guessing') return;
    if (guessItems.length !== roomData.mode) return;

    setLoading(true);
    try {
      const roomRef = doc(
        db,
        'artifacts',
        appId,
        'public',
        'data',
        'ranking_rooms',
        currentRoomId
      );
      await updateDoc(roomRef, {
        [`submissions.${playerId}`]: {
          playerId,
          playerName:
            roomData.players?.[playerId]?.name || nickname || 'プレイヤー',
          ranking: guessItems,
          submitted: true,
          submittedAt: Date.now(),
        },
      });
      setHasSubmittedGuess(true);
      showToast(
        '予想を提出しました！他のプレイヤーの完了を待っています',
        'success'
      );
    } catch (err) {
      console.error('Submit guess error:', err);
      showToast('予想の提出に失敗しました', 'error');
    } finally {
      setLoading(false);
    }
  };

  // --- 主催：締め切って結果発表へ ---
  const handleRevealResults = async () => {
    if (!roomData || roomData.hostId !== playerId) return;

    setLoading(true);
    try {
      const roomRef = doc(
        db,
        'artifacts',
        appId,
        'public',
        'data',
        'ranking_rooms',
        currentRoomId
      );
      const correctList = roomData.correctRanking || [];
      const submissions = roomData.submissions || {};
      const players = { ...(roomData.players || {}) };
      const roundResults = {};

      Object.values(players).forEach((p) => {
        if (p.id === roomData.hostId) return;

        const sub = submissions[p.id];
        const guessList =
          sub && sub.ranking ? sub.ranking : roomData.shuffledItems;
        const scoreData = calculateScoreDetails(correctList, guessList);

        roundResults[p.id] = {
          playerId: p.id,
          playerName: p.name,
          submitted: Boolean(sub && sub.submitted),
          guessRanking: guessList,
          ...scoreData,
        };

        players[p.id] = {
          ...p,
          totalScore: (p.totalScore || 0) + scoreData.totalScore,
        };
      });

      await updateDoc(roomRef, {
        status: 'result',
        players,
        roundResults,
      });
    } catch (err) {
      console.error('Reveal results error:', err);
      showToast('結果集計中にエラーが発生しました', 'error');
    } finally {
      setLoading(false);
    }
  };

  // --- 次の出題者へ交代、または最終結果へ ---
  const handleNextTurnOrFinish = async () => {
    if (!roomData || roomData.hostId !== playerId) return;

    setLoading(true);
    try {
      const roomRef = doc(
        db,
        'artifacts',
        appId,
        'public',
        'data',
        'ranking_rooms',
        currentRoomId
      );
      const order =
        Array.isArray(roomData.playerOrder) && roomData.playerOrder.length > 0
          ? roomData.playerOrder
          : playersList.map((p) => p.id);
      const currentTurn = roomData.currentTurn || 1;

      if (currentTurn >= order.length) {
        await updateDoc(roomRef, {
          status: 'game_over',
        });
      } else {
        const nextTurn = currentTurn + 1;
        const nextHostId = order[nextTurn - 1] || order[0];
        setTopicInput('');
        setHostItems(
          mode === 5 ? ['', '', '', '', ''] : ['', '', '', '', '', '', '']
        );

        await updateDoc(roomRef, {
          status: 'lobby',
          hostId: nextHostId,
          currentTurn: nextTurn,
          round: nextTurn,
          topic: '',
          correctRanking: [],
          shuffledItems: [],
          submissions: {},
          roundResults: {},
        });
      }
    } catch (err) {
      console.error('Next turn error:', err);
      showToast('進行処理に失敗しました', 'error');
    } finally {
      setLoading(false);
    }
  };

  // --- もう一度同じメンバーで遊ぶ（スコア＆ターンリセット） ---
  const handlePlayAgain = async () => {
    if (!roomData) return;

    setLoading(true);
    try {
      const roomRef = doc(
        db,
        'artifacts',
        appId,
        'public',
        'data',
        'ranking_rooms',
        currentRoomId
      );
      const order =
        Array.isArray(roomData.playerOrder) && roomData.playerOrder.length > 0
          ? roomData.playerOrder
          : playersList.map((p) => p.id);
      const firstHostId = order[0];

      const resetPlayers = {};
      Object.values(roomData.players || {}).forEach((p) => {
        resetPlayers[p.id] = {
          ...p,
          totalScore: 0,
        };
      });

      setTopicInput('');
      setHostItems(
        mode === 5 ? ['', '', '', '', ''] : ['', '', '', '', '', '', '']
      );

      await updateDoc(roomRef, {
        status: 'lobby',
        hostId: firstHostId,
        currentTurn: 1,
        round: 1,
        topic: '',
        correctRanking: [],
        shuffledItems: [],
        players: resetPlayers,
        submissions: {},
        roundResults: {},
      });
      showToast('スコアをリセットして新しいゲームを開始しました！', 'success');
    } catch (err) {
      console.error('Play again error:', err);
      showToast('リセットに失敗しました', 'error');
    } finally {
      setLoading(false);
    }
  };

  // --- 並べ替え操作ヘルパー ---
  const moveItem = (list, setList, fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= list.length || fromIdx === toIdx) return;
    const updated = [...list];
    const [moved] = updated.splice(fromIdx, 1);
    updated.splice(toIdx, 0, moved);
    setList(updated);
  };

  // 部屋退出
  const handleLeaveRoom = () => {
    setCurrentRoomId('');
    setRoomData(null);
    setHasSubmittedGuess(false);
    setGuessItems([]);
  };

  // 部屋IDコピー
  const copyRoomId = () => {
    if (!currentRoomId) return;
    navigator.clipboard?.writeText(currentRoomId);
    showToast(`部屋ID「${currentRoomId}」をコピーしました！`, 'success');
  };

  // --- 派生データ ---
  const isHost = roomData?.hostId === playerId;
  const playerOrderList = roomData?.playerOrder
    ? roomData.playerOrder.map((id) => roomData.players?.[id]).filter(Boolean)
    : [];
  const playersList =
    playerOrderList.length > 0
      ? playerOrderList
      : roomData?.players
      ? Object.values(roomData.players).sort((a, b) => a.joinedAt - b.joinedAt)
      : [];
  const currentHostPlayer = roomData?.players?.[roomData?.hostId];
  const totalTurns = playersList.length || 1;
  const currentTurnNum = roomData?.currentTurn || 1;
  const isFinalTurn = currentTurnNum >= totalTurns;
  const guessingPlayers = playersList.filter((p) => p.id !== roomData?.hostId);
  const submittedCount = guessingPlayers.filter(
    (p) => roomData?.submissions?.[p.id]?.submitted
  ).length;
  const leaderboardSorted = [...playersList].sort(
    (a, b) => (b.totalScore || 0) - (a.totalScore || 0)
  );

  // 順位メダルデザイン
  const getRankBadgeStyle = (idx, total) => {
    if (idx === 0)
      return 'bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-500 text-slate-950 shadow-amber-500/30';
    if (idx === 1)
      return 'bg-gradient-to-br from-slate-200 via-slate-300 to-slate-400 text-slate-950 shadow-slate-400/20';
    if (idx === 2)
      return 'bg-gradient-to-br from-amber-600 via-orange-600 to-amber-700 text-white shadow-orange-600/20';
    if (idx === total - 1)
      return 'bg-gradient-to-br from-rose-600 via-red-600 to-rose-800 text-white shadow-rose-600/30 ring-2 ring-rose-400';
    return 'bg-slate-800 text-slate-200 border border-slate-700';
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-fuchsia-500 selection:text-white flex flex-col">
      {/* 背景デコレーション */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-32 -left-32 w-96 h-96 bg-fuchsia-600/15 rounded-full blur-3xl" />
        <div className="absolute top-1/3 -right-32 w-96 h-96 bg-cyan-500/15 rounded-full blur-3xl" />
        <div className="absolute -bottom-32 left-1/3 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl" />
      </div>

      {/* トースト通知 */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md animate-bounce">
          <div
            className={`px-4 py-3 rounded-2xl shadow-2xl border backdrop-blur-md flex items-center gap-3 text-sm font-bold ${
              toast.type === 'error'
                ? 'bg-rose-950/90 border-rose-500 text-rose-100'
                : toast.type === 'success'
                ? 'bg-emerald-950/90 border-emerald-500 text-emerald-100'
                : 'bg-slate-900/95 border-cyan-500/60 text-cyan-100'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
            ) : (
              <Sparkles className="w-5 h-5 text-cyan-400 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      {/* ルール説明モーダル */}
      {showRulesModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-lg w-full p-6 shadow-2xl max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
              <h3 className="text-xl font-extrabold flex items-center gap-2 text-white">
                <HelpCircle className="w-6 h-6 text-fuchsia-400" />
                遊び方・採点ルール
              </h3>
              <button
                onClick={() => setShowRulesModal(false)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-sm text-slate-300 leading-relaxed">
              <div className="bg-slate-800/70 p-4 rounded-2xl border border-slate-700/70">
                <p className="font-bold text-white mb-1">🎯 ゲームの目的</p>
                <p>
                  主催（ゲームマスター）が作った「お題」と「5つ（または7つ）の回答」を見て、
                  <span className="text-cyan-400 font-bold">
                    主催がどの順番（1位〜最下位）に並べたか
                  </span>
                  を当てる心理戦パーティゲームです！
                </p>
              </div>

              <div className="bg-slate-800/70 p-4 rounded-2xl border border-slate-700/70 space-y-2">
                <p className="font-bold text-white">📊 自動採点ルール</p>
                <ul className="space-y-1.5 text-xs sm:text-sm">
                  <li className="flex items-center justify-between bg-slate-900/80 px-3 py-2 rounded-xl">
                    <span className="text-emerald-400 font-bold">
                      ✨ ピタリ賞（順位が完全一致）
                    </span>
                    <span className="font-black text-emerald-300">
                      +2点 / 個
                    </span>
                  </li>
                  <li className="flex items-center justify-between bg-slate-900/80 px-3 py-2 rounded-xl">
                    <span className="text-sky-400 font-bold">
                      👍 ニアピン賞（1つ順位ズレ）
                    </span>
                    <span className="font-black text-sky-300">+1点 / 個</span>
                  </li>
                  <li className="flex items-center justify-between bg-slate-900/80 px-3 py-2 rounded-xl">
                    <span className="text-amber-400 font-bold">
                      👑 完全一致ボーナス（全問ピタリ）
                    </span>
                    <span className="font-black text-amber-300">+10点</span>
                  </li>
                  <li className="bg-rose-950/60 border border-rose-500/40 px-3 py-2.5 rounded-xl space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-rose-400 font-bold">
                        💀 絶対最下位ペナルティ（予想順位別）
                      </span>
                      <span className="font-black text-rose-400">
                        -5 〜 -1点
                      </span>
                    </div>
                    <p className="text-[11px] text-rose-200/90">
                      1位予想: <strong>-5点</strong> / 2位予想:{' '}
                      <strong>-4点</strong> / 3位予想: <strong>-3点</strong> /
                      4位予想: <strong>-2点</strong> / 5〜6位予想:{' '}
                      <strong>-1点</strong>
                    </p>
                  </li>
                </ul>
              </div>

              <div className="bg-indigo-950/40 border border-indigo-500/40 p-4 rounded-2xl">
                <p className="font-bold text-indigo-300 flex items-center gap-1.5 mb-1">
                  <RefreshCw className="w-4 h-4" />
                  1人1問ずつ出題者交代制！
                </p>
                <p className="text-indigo-200/90 text-xs">
                  参加メンバー全員が順番に1問ずつ出題者（主催）を担当します。全員が出題し終えた時点で累計スコアが最も高いプレイヤーが優勝です！
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ヘッダーバー */}
      <header className="relative z-10 border-b border-slate-800/80 bg-slate-950/70 backdrop-blur-md">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-fuchsia-500 via-purple-600 to-cyan-500 flex items-center justify-center shadow-lg shadow-fuchsia-500/20 shrink-0">
              <Trophy className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-black tracking-tight bg-gradient-to-r from-white via-fuchsia-200 to-cyan-200 bg-clip-text text-transparent truncate">
                My Ranking Party
              </h1>
              {roomData && (
                <p className="text-[11px] text-cyan-300 font-bold truncate">
                  {roomData.status === 'game_over'
                    ? '全ラウンド終了 • 最終結果発表'
                    : `第 ${currentTurnNum} / ${totalTurns} 問目：出題者 [${
                        currentHostPlayer?.name || '不明'
                      }] • ${roomData.mode}択`}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setShowRulesModal(true)}
              className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 transition"
            >
              <HelpCircle className="w-4 h-4 text-fuchsia-400" />
              <span>ルール</span>
            </button>

            {currentRoomId && (
              <button
                onClick={handleLeaveRoom}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-700 text-xs font-bold text-slate-300 hover:text-rose-300 flex items-center gap-1 transition"
                title="部屋を出る"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">退出</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* メインコンテンツ */}
      <main className="relative z-10 flex-1 max-w-4xl w-full mx-auto px-4 py-6 sm:py-8">
        {/* ================================================================= */}
        {/* 1. タイトル・ロビー入室画面                                       */}
        {/* ================================================================= */}
        {!currentRoomId && (
          <div className="max-w-xl mx-auto space-y-6">
            <div className="text-center space-y-3 py-2">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-fuchsia-500/10 border border-fuchsia-500/30 text-fuchsia-300 text-xs font-bold">
                <Flame className="w-4 h-4" /> オンライン価値観推理パーティゲーム
              </div>
              <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
                My Tier
              </h2>
              <p className="text-sm text-slate-400 max-w-md mx-auto">
                主催が作った「好きなものランキング」をみんなで推理！
                <br />
                ただし
                <span className="text-rose-400 font-bold">
                  「絶対最下位（地雷枠）」
                </span>
                を最下位以外に置くと最大 -5点 の大減点！
              </p>
            </div>

            {/* プレイヤー名入力カード */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  あなたのニックネーム
                </label>
                <input
                  type="text"
                  maxLength={14}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="例：たろう"
                  className="w-full px-4 py-3.5 rounded-2xl bg-slate-950 border border-slate-700 focus:border-fuchsia-500 focus:ring-2 focus:ring-fuchsia-500/20 outline-none text-white font-bold text-base transition"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                {/* 主催として部屋を作る */}
                <div className="bg-gradient-to-b from-fuchsia-950/40 to-slate-950 border border-fuchsia-500/40 rounded-2xl p-4 flex flex-col justify-between space-y-4">
                  <div>
                    <div className="w-10 h-10 rounded-xl bg-fuchsia-500/20 flex items-center justify-center mb-3">
                      <Crown className="w-5 h-5 text-fuchsia-400" />
                    </div>
                    <h3 className="font-extrabold text-white text-base">
                      部屋を作る
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">
                      最初の出題者としてルームを作成します（1人1問ずつ順番に交代）。
                    </p>
                  </div>
                  <button
                    onClick={handleCreateRoom}
                    disabled={loading}
                    className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-fuchsia-600 to-purple-600 hover:from-fuchsia-500 hover:to-purple-500 disabled:opacity-50 text-white font-extrabold text-sm shadow-lg shadow-fuchsia-600/25 transition transform active:scale-95"
                  >
                    {loading ? '作成中...' : '新しい部屋を作成'}
                  </button>
                </div>

                {/* プレイヤーとして部屋に参加 */}
                <div className="bg-gradient-to-b from-cyan-950/40 to-slate-950 border border-cyan-500/40 rounded-2xl p-4 flex flex-col justify-between space-y-4">
                  <div>
                    <div className="w-10 h-10 rounded-xl bg-cyan-500/20 flex items-center justify-center mb-3">
                      <Users className="w-5 h-5 text-cyan-400" />
                    </div>
                    <h3 className="font-extrabold text-white text-base">
                      部屋に参加
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">
                      友達から共有された6桁の部屋IDを入力して入室します。
                    </p>
                  </div>
                  <div className="space-y-2">
                    <input
                      type="text"
                      maxLength={6}
                      value={roomCodeInput}
                      onChange={(e) =>
                        setRoomCodeInput(e.target.value.toUpperCase())
                      }
                      placeholder="部屋ID (例: AB12CD)"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 outline-none text-center font-mono font-black tracking-widest text-white uppercase text-sm"
                    />
                    <button
                      onClick={handleJoinRoom}
                      disabled={loading}
                      className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 disabled:opacity-50 text-white font-extrabold text-sm shadow-lg shadow-cyan-600/25 transition transform active:scale-95"
                    >
                      {loading ? '入室中...' : '部屋に参加する'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* 2. 待機ロビー画面                                                 */}
        {/* ================================================================= */}
        {currentRoomId && roomData?.status === 'lobby' && (
          <div className="space-y-6">
            {/* 進行ステータス＆出題ローテーションバー */}
            <div className="bg-gradient-to-r from-fuchsia-950/60 via-slate-900 to-cyan-950/60 border border-fuchsia-500/30 rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="px-3 py-1.5 rounded-xl bg-fuchsia-500/20 border border-fuchsia-400/40 text-fuchsia-300 text-xs font-black">
                  第 {currentTurnNum} / {totalTurns} 問目
                </div>
                <div>
                  <p className="text-xs text-slate-400 font-bold">
                    今回の出題者（主催）
                  </p>
                  <p className="text-base sm:text-lg font-black text-white flex items-center gap-1.5">
                    <Crown className="w-4 h-4 text-amber-400" />
                    <span>{currentHostPlayer?.name}</span>
                    {isHost && (
                      <span className="text-xs text-cyan-400 font-bold">
                        (あなたの番です！)
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="text-xs text-slate-300 bg-slate-950/70 px-3.5 py-2 rounded-2xl border border-slate-800">
                1人1問ずつ出題 → 全員完了で最終結果発表
              </div>
            </div>

            {/* 部屋情報 & 参加者バー */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* 部屋IDカード */}
              <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 flex flex-col justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-400">
                    ROOM ID（友達に共有）
                  </span>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-3xl font-mono font-black tracking-widest text-cyan-400">
                      {currentRoomId}
                    </span>
                    <button
                      onClick={copyRoomId}
                      className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition flex items-center gap-1.5 text-xs font-bold"
                    >
                      <Copy className="w-4 h-4 text-cyan-400" />
                      <span>コピー</span>
                    </button>
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
                  <span>現在の進行</span>
                  <span className="font-bold text-white">
                    第 {currentTurnNum} / {totalTurns} 問
                  </span>
                </div>
              </div>

              {/* 参加者一覧＆出題順カード */}
              <div className="md:col-span-2 bg-slate-900/90 border border-slate-800 rounded-3xl p-5">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-slate-400 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-fuchsia-400" />
                    参加メンバー＆出題順（{playersList.length}人）
                  </span>
                  <span className="text-xs text-amber-400 font-bold">
                    累計スコア表示中
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {playersList.map((p, index) => {
                    const isCurrentTurnHost = p.id === roomData.hostId;
                    const isDoneHost = index + 1 < currentTurnNum;
                    return (
                      <div
                        key={p.id}
                        className={`px-3.5 py-2 rounded-2xl border flex items-center gap-2 text-sm font-bold ${
                          isCurrentTurnHost
                            ? 'bg-amber-950/40 border-amber-400/60 text-amber-100'
                            : p.id === playerId
                            ? 'bg-cyan-950/50 border-cyan-500/50 text-cyan-100'
                            : 'bg-slate-800/80 border-slate-700 text-slate-200'
                        }`}
                      >
                        <span className="text-[11px] font-black px-1.5 py-0.5 rounded bg-slate-950/80 text-slate-400">
                          {index + 1}番目
                        </span>
                        {isCurrentTurnHost ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 text-[10px] font-black border border-amber-500/40">
                            <Crown className="w-3 h-3" /> 出題中
                          </span>
                        ) : isDoneHost ? (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                            <Check className="w-3 h-3" /> 出題済
                          </span>
                        ) : (
                          <span className="w-2 h-2 rounded-full bg-slate-500" />
                        )}
                        <span>{p.name}</span>
                        {p.id === playerId && (
                          <span className="text-[10px] text-cyan-400">
                            (あなた)
                          </span>
                        )}
                        <span className="ml-1 px-2 py-0.5 rounded-full bg-slate-900 text-amber-300 text-xs font-black">
                          {p.totalScore || 0}pt
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 主催者専用：出題作成エリア */}
            {isHost ? (
              <div className="bg-slate-900/95 border border-fuchsia-500/40 rounded-3xl p-6 shadow-2xl space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                  <div>
                    <h2 className="text-xl font-black text-white flex items-center gap-2">
                      <Crown className="w-5 h-5 text-amber-400" />
                      今回のランキングを作成する
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      上から「1位」〜「最下位」の順になるように選択肢を入力・並べ替えてください
                    </p>
                  </div>

                  {/* TOP5 / TOP7 切り替え & お題サンプル */}
                  <div className="flex items-center gap-2">
                    <div className="bg-slate-950 p-1 rounded-xl border border-slate-800 flex">
                      <button
                        type="button"
                        onClick={() => handleModeChange(5)}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition ${
                          mode === 5
                            ? 'bg-fuchsia-600 text-white shadow'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        TOP 5
                      </button>
                      <button
                        type="button"
                        onClick={() => handleModeChange(7)}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition ${
                          mode === 7
                            ? 'bg-fuchsia-600 text-white shadow'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        TOP 7
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleFillSample}
                      className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-bold border border-slate-700 flex items-center gap-1.5 transition"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>サンプル入力</span>
                    </button>
                  </div>
                </div>

                {/* お題入力 */}
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-2">
                    お題（ランキングのテーマ）
                  </label>
                  <input
                    type="text"
                    value={topicInput}
                    onChange={(e) => setTopicInput(e.target.value)}
                    placeholder="例：好きなコンビニスイーツランキング！（最下位は絶対買わない物）"
                    className="w-full px-4 py-3.5 rounded-2xl bg-slate-950 border border-slate-700 focus:border-fuchsia-500 outline-none text-white font-bold text-sm sm:text-base"
                  />
                </div>

                {/* 選択肢リスト（ドラッグ＆上下ボタンで順位入れ替え） */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-300">
                      あなたの正解ランキング（ドラッグまたは矢印で順位変更）
                    </span>
                    <span className="text-xs text-rose-400 font-bold flex items-center gap-1">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      {mode}位＝絶対最下位（地雷枠）
                    </span>
                  </div>

                  {hostItems.map((val, idx) => {
                    const isMine = idx === mode - 1;
                    return (
                      <div
                        key={idx}
                        draggable
                        onDragStart={() => setDraggedHostIdx(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (draggedHostIdx !== null) {
                            moveItem(
                              hostItems,
                              setHostItems,
                              draggedHostIdx,
                              idx
                            );
                            setDraggedHostIdx(null);
                          }
                        }}
                        className={`flex items-center gap-2.5 p-2.5 rounded-2xl border transition ${
                          isMine
                            ? 'bg-rose-950/35 border-rose-500/60 shadow-lg shadow-rose-950/30'
                            : 'bg-slate-950/90 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="cursor-grab active:cursor-grabbing text-slate-600 hover:text-slate-400 pl-1">
                          <GripVertical className="w-4 h-4" />
                        </div>

                        <div
                          className={`w-10 h-10 rounded-xl flex flex-col items-center justify-center font-black text-xs shrink-0 shadow ${getRankBadgeStyle(
                            idx,
                            mode
                          )}`}
                        >
                          <span>{idx + 1}位</span>
                          {isMine && (
                            <span className="text-[9px] leading-none mt-0.5">
                              地雷
                            </span>
                          )}
                        </div>

                        <input
                          type="text"
                          value={val}
                          onChange={(e) => {
                            const updated = [...hostItems];
                            updated[idx] = e.target.value;
                            setHostItems(updated);
                          }}
                          placeholder={
                            isMine
                              ? `【絶対最下位】一番嫌い・ありえない回答を入力`
                              : `${idx + 1}位の回答を入力`
                          }
                          className="flex-1 bg-transparent px-2 py-2 text-sm sm:text-base font-bold text-white placeholder:text-slate-600 outline-none"
                        />

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              moveItem(hostItems, setHostItems, idx, idx - 1)
                            }
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-25 text-slate-300 transition"
                            title="1つ上へ"
                          >
                            <ArrowUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === mode - 1}
                            onClick={() =>
                              moveItem(hostItems, setHostItems, idx, idx + 1)
                            }
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-25 text-slate-300 transition"
                            title="1つ下へ"
                          >
                            <ArrowDown className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* 出題スタートボタン */}
                <div className="pt-2">
                  {playersList.length < 2 && (
                    <p className="text-xs text-amber-400 text-center mb-3 font-bold">
                      ※現在あなた1人だけです。友達に部屋ID「{currentRoomId}
                      」を教えて参加してもらってから開始するのがおすすめです！
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={handleStartGame}
                    disabled={loading}
                    className="w-full py-4 rounded-2xl bg-gradient-to-r from-fuchsia-600 via-purple-600 to-cyan-600 hover:from-fuchsia-500 hover:to-cyan-500 text-white font-black text-base sm:text-lg shadow-xl shadow-fuchsia-600/25 flex items-center justify-center gap-2 transition transform active:scale-98"
                  >
                    <Play className="w-5 h-5 fill-current" />
                    <span>この内容で出題スタート！</span>
                  </button>
                </div>
              </div>
            ) : (
              /* プレイヤー側の待機画面 */
              <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-10 text-center space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center mx-auto animate-pulse">
                  <Crown className="w-8 h-8 text-cyan-400" />
                </div>
                <h3 className="text-xl font-black text-white">
                  今回の出題者（{currentHostPlayer?.name || 'ホスト'}
                  ）がお題とランキングを作成中です...
                </h3>
                <p className="text-sm text-slate-400 max-w-md mx-auto">
                  出題が完了すると自動的に予想画面に切り替わります！
                  <br />
                  「絶対最下位（地雷枠）」を見抜いて高得点を狙いましょう。
                </p>
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* 3. 予想フェーズ画面                                               */}
        {/* ================================================================= */}
        {currentRoomId && roomData?.status === 'guessing' && (
          <div className="space-y-6">
            {/* お題バナー */}
            <div className="bg-gradient-to-r from-fuchsia-950/80 via-slate-900 to-cyan-950/80 border border-fuchsia-500/40 rounded-3xl p-6 text-center shadow-xl">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/70 border border-slate-700 text-xs font-bold text-cyan-300 mb-2">
                <span>
                  第 {currentTurnNum} / {totalTurns} 問目 • 出題者：
                  {currentHostPlayer?.name}
                </span>
                <span>•</span>
                <span>TOP {roomData.mode}</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-white leading-snug">
                「{roomData.topic}」
              </h2>
            </div>

            {/* 主催者視点：進行状況モニター */}
            {isHost ? (
              <div className="bg-slate-900/95 border border-slate-800 rounded-3xl p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                  <div>
                    <h3 className="text-lg font-black text-white">
                      プレイヤーの回答状況
                    </h3>
                    <p className="text-xs text-slate-400">
                      全員の提出が完了したら「締め切って結果発表」を押してください
                    </p>
                  </div>
                  <div className="px-4 py-2 rounded-2xl bg-cyan-950/60 border border-cyan-500/40 text-cyan-300 font-black text-sm">
                    提出完了：{submittedCount} / {guessingPlayers.length} 人
                  </div>
                </div>

                {/* プレイヤーごとの提出ステータス */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {guessingPlayers.length === 0 ? (
                    <p className="text-sm text-slate-400 col-span-2 text-center py-4">
                      回答プレイヤーがいません。
                    </p>
                  ) : (
                    guessingPlayers.map((p) => {
                      const done = roomData.submissions?.[p.id]?.submitted;
                      return (
                        <div
                          key={p.id}
                          className={`p-4 rounded-2xl border flex items-center justify-between ${
                            done
                              ? 'bg-emerald-950/30 border-emerald-500/50 text-emerald-100'
                              : 'bg-slate-950 border-slate-800 text-slate-400'
                          }`}
                        >
                          <span className="font-bold text-sm">{p.name}</span>
                          {done ? (
                            <span className="inline-flex items-center gap-1 text-xs font-black text-emerald-400">
                              <CheckCircle2 className="w-4 h-4" /> 提出済み
                            </span>
                          ) : (
                            <span className="text-xs font-bold animate-pulse text-amber-400">
                              推理中...
                            </span>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* 主催の正解カンペ表示 */}
                <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4">
                  <p className="text-xs font-bold text-slate-400 mb-2.5">
                    あなたが設定した正解順位（確認用）
                  </p>
                  <div className="space-y-1.5">
                    {roomData.correctRanking?.map((item, idx) => (
                      <div
                        key={idx}
                        className="flex items-center gap-2.5 text-sm"
                      >
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black ${getRankBadgeStyle(
                            idx,
                            roomData.mode
                          )}`}
                        >
                          {idx + 1}
                        </span>
                        <span className="font-bold text-slate-200">{item}</span>
                        {idx === roomData.mode - 1 && (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-rose-500/20 text-rose-400 font-black border border-rose-500/40">
                            絶対最下位（地雷）
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  onClick={handleRevealResults}
                  disabled={loading}
                  className="w-full py-4 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:from-amber-400 hover:to-rose-400 text-slate-950 font-black text-base sm:text-lg shadow-xl shadow-orange-500/25 transition transform active:scale-98"
                >
                  {loading ? '集計中...' : '回答を締め切って結果発表へ！'}
                </button>
              </div>
            ) : (
              /* プレイヤー視点：ランキング予想並べ替え画面 */
              <div className="bg-slate-900/95 border border-cyan-500/40 rounded-3xl p-6 shadow-2xl space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-4">
                  <div>
                    <h3 className="text-lg font-black text-white">
                      {currentHostPlayer?.name}さんの順位を予想しよう！
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      1位〜{roomData.mode}
                      位までドラッグまたは矢印で並べ替えてください
                    </p>
                  </div>
                  <div className="px-3 py-1.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-rose-400" />
                    <span>地雷を最下位以外に置くと 1位:-5点 〜 -1点！</span>
                  </div>
                </div>

                {/* 並べ替えリスト */}
                <div className="space-y-2.5">
                  {guessItems.map((item, idx) => {
                    const isBottomSlot = idx === roomData.mode - 1;
                    return (
                      <div
                        key={item}
                        draggable={!hasSubmittedGuess}
                        onDragStart={() => setDraggedGuessIdx(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (!hasSubmittedGuess && draggedGuessIdx !== null) {
                            moveItem(
                              guessItems,
                              setGuessItems,
                              draggedGuessIdx,
                              idx
                            );
                            setDraggedGuessIdx(null);
                          }
                        }}
                        className={`flex items-center gap-3 p-3 rounded-2xl border transition select-none ${
                          isBottomSlot
                            ? 'bg-rose-950/30 border-rose-500/60'
                            : 'bg-slate-950 border-slate-800 hover:border-cyan-500/50'
                        } ${
                          hasSubmittedGuess
                            ? 'opacity-80'
                            : 'cursor-grab active:cursor-grabbing'
                        }`}
                      >
                        {!hasSubmittedGuess && (
                          <GripVertical className="w-4 h-4 text-slate-600 shrink-0" />
                        )}

                        <div
                          className={`w-11 h-11 rounded-xl flex flex-col items-center justify-center font-black text-xs shrink-0 shadow ${getRankBadgeStyle(
                            idx,
                            roomData.mode
                          )}`}
                        >
                          <span>{idx + 1}位</span>
                          {isBottomSlot && (
                            <span className="text-[9px] leading-none mt-0.5">
                              地雷枠
                            </span>
                          )}
                        </div>

                        <div className="flex-1 font-extrabold text-sm sm:text-base text-white">
                          {item}
                        </div>

                        {!hasSubmittedGuess && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() =>
                                moveItem(
                                  guessItems,
                                  setGuessItems,
                                  idx,
                                  idx - 1
                                )
                              }
                              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-25 text-slate-200 transition"
                            >
                              <ArrowUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === roomData.mode - 1}
                              onClick={() =>
                                moveItem(
                                  guessItems,
                                  setGuessItems,
                                  idx,
                                  idx + 1
                                )
                              }
                              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-25 text-slate-200 transition"
                            >
                              <ArrowDown className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* 提出ボタン or 提出済み待機メッセージ */}
                {hasSubmittedGuess ? (
                  <div className="bg-emerald-950/40 border border-emerald-500/40 rounded-2xl p-5 text-center space-y-2">
                    <div className="inline-flex items-center gap-2 text-emerald-400 font-black text-base">
                      <CheckCircle2 className="w-5 h-5" />
                      <span>予想を提出しました！</span>
                    </div>
                    <p className="text-xs text-slate-300">
                      他のプレイヤーの提出と、出題者（{currentHostPlayer?.name}
                      ）の結果発表を待っています（{submittedCount}/
                      {guessingPlayers.length}人完了）
                    </p>
                  </div>
                ) : (
                  <button
                    onClick={handleSubmitGuess}
                    disabled={loading}
                    className="w-full py-4 rounded-2xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-black text-base sm:text-lg shadow-xl shadow-cyan-600/25 flex items-center justify-center gap-2 transition transform active:scale-98"
                  >
                    <Send className="w-5 h-5" />
                    <span>
                      {loading ? '送信中...' : 'この順位で予想を確定する！'}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* 4. 結果発表・自動採点画面（各問終了時）                           */}
        {/* ================================================================= */}
        {currentRoomId && roomData?.status === 'result' && (
          <div className="space-y-6">
            {/* タイトル */}
            <div className="text-center space-y-1">
              <span className="inline-block px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-black">
                第 {currentTurnNum} / {totalTurns} 問目 結果発表（出題：
                {currentHostPlayer?.name}）
              </span>
              <h2 className="text-2xl sm:text-3xl font-black text-white">
                「{roomData.topic}」
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* 左カラム：主催の正解ランキング */}
              <div className="lg:col-span-5 bg-slate-900/95 border border-fuchsia-500/40 rounded-3xl p-5 shadow-xl space-y-4 h-fit">
                <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
                  <Crown className="w-5 h-5 text-amber-400" />
                  <h3 className="font-black text-white text-base">
                    {currentHostPlayer?.name}さんの正解順位
                  </h3>
                </div>

                <div className="space-y-2">
                  {roomData.correctRanking?.map((item, idx) => {
                    const isMine = idx === roomData.mode - 1;
                    return (
                      <div
                        key={idx}
                        className={`p-3 rounded-2xl border flex items-center gap-3 ${
                          isMine
                            ? 'bg-rose-950/40 border-rose-500/60'
                            : 'bg-slate-950/90 border-slate-800'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs shrink-0 ${getRankBadgeStyle(
                            idx,
                            roomData.mode
                          )}`}
                        >
                          {idx + 1}位
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-extrabold text-sm text-white truncate">
                            {item}
                          </p>
                          {isMine && (
                            <p className="text-[10px] font-black text-rose-400">
                              💀 絶対最下位（最下位以外は -5〜-1点）
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 右カラム：各プレイヤーの採点結果詳細 */}
              <div className="lg:col-span-7 space-y-4">
                {Object.values(roomData.roundResults || {}).length === 0 ? (
                  <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-8 text-center text-slate-400 text-sm">
                    このラウンドの回答プレイヤーはいませんでした。
                  </div>
                ) : (
                  Object.values(roomData.roundResults || {})
                    .sort((a, b) => b.totalScore - a.totalScore)
                    .map((res) => (
                      <div
                        key={res.playerId}
                        className="bg-slate-900/95 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-4"
                      >
                        {/* プレイヤー名 & 今回獲得スコア */}
                        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                          <div className="flex items-center gap-2">
                            <span className="font-black text-lg text-white">
                              {res.playerName}
                            </span>
                            {res.isPerfect && (
                              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400 text-amber-300 text-xs font-black animate-pulse">
                                👑 完全一致 +10pt!
                              </span>
                            )}
                          </div>
                          <div className="text-right">
                            <span className="text-xs text-slate-400 block">
                              今回スコア
                            </span>
                            <span
                              className={`text-2xl font-black ${
                                res.totalScore > 0
                                  ? 'text-emerald-400'
                                  : res.totalScore < 0
                                  ? 'text-rose-400'
                                  : 'text-slate-200'
                              }`}
                            >
                              {res.totalScore > 0
                                ? `+${res.totalScore}`
                                : res.totalScore}
                              点
                            </span>
                          </div>
                        </div>

                        {/* 1位〜最下位の予想内訳 */}
                        <div className="space-y-1.5">
                          {res.itemResults?.map((ir, idx) => (
                            <div
                              key={idx}
                              className={`px-3 py-2 rounded-xl text-xs sm:text-sm flex items-center justify-between gap-2 ${
                                ir.badge === 'mine'
                                  ? 'bg-rose-950/60 border border-rose-500/50 text-rose-100'
                                  : ir.badge === 'exact'
                                  ? 'bg-emerald-950/40 border border-emerald-500/40 text-emerald-100'
                                  : ir.badge === 'near'
                                  ? 'bg-sky-950/40 border border-sky-500/40 text-sky-100'
                                  : 'bg-slate-950/70 border border-slate-800/80 text-slate-400'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-black w-7 shrink-0">
                                  {ir.rank}位
                                </span>
                                <span className="font-bold truncate">
                                  {ir.item}
                                </span>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-lg text-[11px] font-black shrink-0 ${
                                  ir.badge === 'mine'
                                    ? 'bg-rose-600 text-white'
                                    : ir.badge === 'exact'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : ir.badge === 'near'
                                    ? 'bg-sky-500/20 text-sky-300'
                                    : 'bg-slate-800 text-slate-400'
                                }`}
                              >
                                {ir.label}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                )}
              </div>
            </div>

            {/* 総合ランキング（リーダーボード） */}
            <div className="bg-slate-900/95 border border-amber-500/30 rounded-3xl p-6 shadow-xl">
              <h3 className="text-base font-black text-amber-300 flex items-center gap-2 mb-4">
                <Award className="w-5 h-5" />
                現在の累計スコアランキング
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {leaderboardSorted.map((p, idx) => (
                  <div
                    key={p.id}
                    className={`p-3.5 rounded-2xl border flex items-center justify-between ${
                      idx === 0
                        ? 'bg-amber-950/30 border-amber-400/50'
                        : 'bg-slate-950 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center font-black text-xs shrink-0 ${
                          idx === 0
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="font-bold text-sm text-white truncate">
                        {p.name}
                      </span>
                    </div>
                    <span className="font-black text-base text-amber-300 shrink-0">
                      {p.totalScore || 0}pt
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 次の出題者へ進む or 最終結果発表へ */}
            {isHost ? (
              <div className="flex justify-center pt-2">
                <button
                  onClick={handleNextTurnOrFinish}
                  disabled={loading}
                  className="px-8 py-4 rounded-2xl bg-gradient-to-r from-fuchsia-600 to-cyan-600 hover:from-fuchsia-500 hover:to-cyan-500 text-white font-black text-base shadow-xl shadow-fuchsia-600/25 flex items-center gap-2 transition transform active:scale-95"
                >
                  {isFinalTurn ? (
                    <>
                      <Trophy className="w-5 h-5" />
                      <span>全員の出題完了！最終結果発表へ</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-5 h-5" />
                      <span>
                        次の出題者（{playersList[currentTurnNum]?.name}
                        さん）へ交代！
                      </span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <p className="text-center text-xs text-slate-400">
                現在の出題者（{currentHostPlayer?.name}
                ）が次の画面へ進むのを待っています...
              </p>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* 5. 最終結果発表画面（全員が1問ずつ出題終了）                     */}
        {/* ================================================================= */}
        {currentRoomId && roomData?.status === 'game_over' && (
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="bg-gradient-to-b from-amber-500/20 via-slate-900 to-slate-900 border border-amber-400/50 rounded-3xl p-8 text-center shadow-2xl space-y-4">
              <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-600 flex items-center justify-center mx-auto shadow-xl shadow-amber-500/30">
                <Trophy className="w-10 h-10 text-slate-950" />
              </div>

              <div className="space-y-1">
                <span className="text-xs font-black tracking-widest uppercase text-amber-300">
                  FINAL RESULTS • 全員出題完了！
                </span>
                <h2 className="text-3xl sm:text-4xl font-black text-white">
                  優勝：{leaderboardSorted[0]?.name} さん！
                </h2>
                <p className="text-amber-300 font-black text-xl">
                  最終スコア：{leaderboardSorted[0]?.totalScore || 0} pt
                </p>
              </div>

              {/* 全員最終順位表 */}
              <div className="pt-4 space-y-2.5 text-left">
                {leaderboardSorted.map((p, idx) => (
                  <div
                    key={p.id}
                    className={`p-4 rounded-2xl border flex items-center justify-between ${
                      idx === 0
                        ? 'bg-gradient-to-r from-amber-950/70 to-slate-900 border-amber-400 text-white shadow-lg'
                        : idx === 1
                        ? 'bg-slate-800/80 border-slate-500 text-slate-100'
                        : idx === 2
                        ? 'bg-orange-950/30 border-orange-700/60 text-slate-200'
                        : 'bg-slate-950 border-slate-800 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-sm ${
                          idx === 0
                            ? 'bg-amber-400 text-slate-950'
                            : idx === 1
                            ? 'bg-slate-300 text-slate-950'
                            : idx === 2
                            ? 'bg-amber-700 text-white'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {idx + 1}位
                      </span>
                      <div>
                        <p className="font-black text-base flex items-center gap-1.5">
                          <span>{p.name}</span>
                          {idx === 0 && (
                            <Crown className="w-4 h-4 text-amber-400" />
                          )}
                        </p>
                      </div>
                    </div>
                    <span className="text-xl font-black text-amber-300">
                      {p.totalScore || 0} pt
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-4 flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={handlePlayAgain}
                  disabled={loading}
                  className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-fuchsia-600 to-cyan-600 hover:from-fuchsia-500 hover:to-cyan-500 text-white font-black text-sm sm:text-base shadow-lg flex items-center gap-2 transition"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>同じメンバーでもう1周遊ぶ</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
