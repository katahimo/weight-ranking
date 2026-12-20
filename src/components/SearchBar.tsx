import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, MicOff, RotateCcw, Search } from 'lucide-react';
import { RubyText } from './RubyText';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionErrorEventLike {
  error: string;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
}

interface SearchBarProps {
  onSubmitQuery: (query: string) => void;
  isLoading: boolean;
  errorMessage: string | null;
  onClearError: () => void;
  onRetry?: () => void;
}

export const SearchBar: React.FC<SearchBarProps> = ({
  onSubmitQuery,
  isLoading,
  errorMessage,
  onClearError,
  onRetry,
}) => {
  const [query, setQuery] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const speechSupported = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }, []);

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
    };
  }, []);

  const triggerSubmit = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;
    setVoiceError(null);
    onClearError();
    onSubmitQuery(trimmed);
    setQuery('');
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    triggerSubmit(query);
  };

  const toggleVoice = () => {
    if (!speechSupported) {
      setVoiceError('このブラウザは 音声認識（マイク）に たいおう していません。Chrome や Edge で おためしください。');
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    setVoiceError(null);
    onClearError();

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechCtor) return;

    try {
      const rec = new SpeechCtor();
      rec.lang = 'ja-JP';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setIsListening(true);
      };

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = '';
        let finalText = '';
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          const text = res[0]?.transcript ?? '';
          if (res.isFinal) {
            finalText += text;
          } else {
            interim += text;
          }
        }
        if (finalText.trim()) {
          const cleaned = finalText.trim().replace(/[。、！？!?]+$/g, '');
          setQuery(cleaned);
          setIsListening(false);
          inputRef.current?.focus();
        } else if (interim.trim()) {
          setQuery(interim.trim());
        }
      };

      rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
        setIsListening(false);
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceError('マイクの つかう きょかが ありません。ブラウザの せっていで マイクを きょか してください。');
        } else if (event.error === 'no-speech') {
          setVoiceError('こえが きこえませんでした。もういちど マイクを おして はなしてね。');
        } else if (event.error !== 'aborted') {
          setVoiceError(`音声認識で エラーが おきました（${event.error}）。もじで いれてみてね。`);
        }
      };

      rec.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      setIsListening(false);
      setVoiceError('マイクを ひらけませんでした。もじで にゅうりょく してください。');
    }
  };

  return (
    <div className="relative w-full">
      <form
        onSubmit={handleFormSubmit}
        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 bg-white border-2 border-[#B7C8C1] rounded-2xl p-2.5 focus-within:border-[#245E4F] transition-colors"
      >
        <div className="relative flex-1 flex items-center min-w-0">
          <Search className="w-5 h-5 text-[#55625D] ml-3 shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            autoComplete="off"
            onChange={(e) => {
              setQuery(e.target.value);
              if (voiceError) setVoiceError(null);
              if (errorMessage) onClearError();
            }}
            placeholder={
              isListening
                ? 'ききとり中… ものの なまえを いってね！'
                : 'しらべたい ものの なまえを いれてね（マイクでも はなせるよ）'
            }
            disabled={isLoading}
            className="w-full px-3 py-3 text-lg lg:text-xl font-bold text-[#1E2A26] placeholder:text-[#87938E] placeholder:font-medium bg-transparent focus:outline-none min-w-0"
            aria-label="重さを調べることば"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleVoice}
            disabled={isLoading}
            aria-pressed={isListening}
            aria-label={isListening ? '音声認識をとめる' : 'マイクで話す'}
            className={`inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-bold text-base transition-all cursor-pointer whitespace-nowrap shrink-0 min-h-[48px] ${
              isListening
                ? 'bg-[#C8323C] text-white ring-4 ring-[#C8323C]/25'
                : 'bg-[#E4EFEA] text-[#184237] border border-[#F2C45E] hover:bg-[#FDF3D8]'
            }`}
          >
            {isListening ? (
              <>
                <MicOff className="w-5 h-5 shrink-0" />
                <span>ききとり中…</span>
              </>
            ) : (
              <>
                <Mic className="w-5 h-5 shrink-0" />
                <span>マイク</span>
              </>
            )}
          </button>

          <button
            type="submit"
            disabled={isLoading || !query.trim()}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#245E4F] hover:bg-[#184237] disabled:bg-[#D5E0DB] disabled:text-[#87938E] text-white font-extrabold text-base lg:text-lg transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 min-h-[48px]"
          >
            <span>
              <RubyText text="しらべる" />
            </span>
          </button>
        </div>
      </form>

      {/* Voice or API Error Message */}
      {(voiceError || errorMessage) && (
        <div
          role="alert"
          className="mt-2.5 px-4 py-2.5 rounded-xl bg-[#FBEDEE] border border-[#EBC2C5] text-[#9E2530] text-sm font-bold flex flex-wrap items-center justify-between gap-3"
        >
          <span>{voiceError || errorMessage}</span>
          {!voiceError && errorMessage && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C8323C] hover:bg-[#9E2530] text-white text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>もういちど ためす</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
