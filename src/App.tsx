import { useState } from 'react';
import { ModuleId } from './types/engine';
import { Header } from './components/Header';
import { BrowserPipelineLab } from './components/BrowserPipelineLab';
import { JsEngineLab } from './components/JsEngineLab';
import { EventLoopLab } from './components/EventLoopLab';
import { WebWorkerLab } from './components/WebWorkerLab';
import { WebRtcLab } from './components/WebRtcLab';
import { KeywordAtlasModal } from './components/KeywordAtlasModal';

export default function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>('js-engine');
  const [eventLoopView, setEventLoopView] = useState<'guided' | 'promises' | 'sandbox'>('promises');
  const [atlasOpen, setAtlasOpen] = useState<boolean>(false);

  const navigateModule = (id: ModuleId) => {
    setActiveModule(id);
    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Header
        activeModule={activeModule}
        onSelectModule={navigateModule}
        onOpenAtlas={() => setAtlasOpen(true)}
      />

      <main className="flex-1 w-full max-w-[1380px] mx-auto px-6 py-8">
        {activeModule === 'browser' && <BrowserPipelineLab />}
        {activeModule === 'js-engine' && <JsEngineLab />}
        {activeModule === 'event-loop' && (
          <EventLoopLab key={eventLoopView} initialView={eventLoopView} />
        )}
        {activeModule === 'web-workers' && <WebWorkerLab />}
        {activeModule === 'webrtc' && <WebRtcLab />}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1380px] mx-auto px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
          <span>Runtime Atlas · Interactive Browser &amp; JavaScript Engine Architecture</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigateModule('browser')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Rendering Pipeline
            </button>
            <button
              type="button"
              onClick={() => navigateModule('js-engine')}
              className="hover:text-slate-900 cursor-pointer"
            >
              V8 &amp; ES6 Concepts
            </button>
            <button
              type="button"
              onClick={() => {
                setEventLoopView('promises');
                navigateModule('event-loop');
              }}
              className="hover:text-slate-900 cursor-pointer"
            >
              Promises &amp; async/await
            </button>
            <button
              type="button"
              onClick={() => {
                setEventLoopView('guided');
                navigateModule('event-loop');
              }}
              className="hover:text-slate-900 cursor-pointer"
            >
              Event Loop
            </button>
            <button
              type="button"
              onClick={() => navigateModule('web-workers')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Workers
            </button>
            <button
              type="button"
              onClick={() => navigateModule('webrtc')}
              className="hover:text-slate-900 cursor-pointer"
            >
              WebRTC
            </button>
          </div>
        </div>
      </footer>

      <KeywordAtlasModal isOpen={atlasOpen} onClose={() => setAtlasOpen(false)} />
    </div>
  );
}
