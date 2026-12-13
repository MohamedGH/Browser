import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, ChevronRight, Clock3, Layers, Monitor, Pause, Play, RotateCcw } from 'lucide-react';
import { RealFrameCapture } from './RealFrameCapture';

type Hz = 60 | 120 | 144;
type StageId = 'input' | 'js' | 'style' | 'layout' | 'paint' | 'raster' | 'commit' | 'composite' | 'present';
type ScenarioId = 'geometry' | 'color' | 'transform' | 'blocking';
type Stage = { id: StageId; label: string; thread: string; input: string; work: string; output: string; hint: string; lane: 'main' | 'raster' | 'gpu' | 'display' };
const stages: Stage[] = [
  { id:'input',label:'Événements',thread:'Renderer · Main Thread',input:'Événement utilisateur, timer ou tâche du navigateur.',work:'Le navigateur distribue l’événement au renderer. Un gestionnaire peut demander une mise à jour visuelle.',output:'Tâche à traiter et changement visuel éventuel.',hint:'Une frame ne commence pas nécessairement par un événement utilisateur.',lane:'main' },
  { id:'js',label:'JavaScript & rAF',thread:'Renderer · Main Thread',input:'Callbacks, tâches JavaScript et requestAnimationFrame.',work:'Le moteur exécute le code. Les callbacks rAF sont appelés avant la mise à jour visuelle concernée.',output:'DOM modifié, styles invalidés ou valeurs à appliquer.',hint:'Une longue tâche synchrone bloque le thread principal.',lane:'main' },
  { id:'style',label:'Recalcul des styles',thread:'Renderer · Main Thread',input:'DOM, CSSOM, règles CSS et éléments invalidés.',work:'Résolution de la cascade, héritage, sélecteurs et valeurs calculées, souvent sur le sous-arbre affecté.',output:'Styles calculés des éléments concernés.',hint:'Une couleur change le style, sans imposer nécessairement un Layout.',lane:'main' },
  { id:'layout',label:'Layout · Géométrie',thread:'Renderer · Main Thread',input:'Styles calculés et contraintes de mise en page.',work:'Calcul des tailles, positions et fragments nécessaires à la mise en page.',output:'Boîtes et fragments positionnés.',hint:'Largeur/hauteur peuvent invalider le Layout ; transform ne change pas le flux.',lane:'main' },
  { id:'paint',label:'Paint · Dessin',thread:'Renderer · Main Thread',input:'Fragments de Layout et styles visuels.',work:'Enregistrement des opérations de dessin : fonds, bordures, texte, ombres et images.',output:'Commandes graphiques / paint records.',hint:'Paint décrit quoi dessiner ; ce n’est pas encore un bitmap.',lane:'main' },
  { id:'raster',label:'Rasterisation',thread:'Raster worker threads',input:'Paint records et tuiles à actualiser.',work:'Le travail est réparti en tâches de rasterisation pour préparer les tuiles nécessaires.',output:'Tuiles rasterisées utilisables par le compositeur.',hint:'La rasterisation peut se chevaucher avec d’autres traitements.',lane:'raster' },
  { id:'commit',label:'Commit & activation',thread:'Compositor Thread',input:'Mises à jour de la scène, des couches et de leurs propriétés.',work:'Transmission des changements utiles et préparation de l’arbre de couches.',output:'Layer tree / propriétés activées.',hint:'Le navigateur transmet les changements requis, pas une reconstruction complète.',lane:'gpu' },
  { id:'composite',label:'Composition · GPU',thread:'Compositor · Viz / GPU',input:'Couches, transformations, opacités et tuiles prêtes.',work:'Assemblage des couches et préparation d’une frame composée.',output:'CompositorFrame soumise au système d’affichage.',hint:'Une animation sur couche déjà prête peut éviter un nouveau Paint/Raster.',lane:'gpu' },
  { id:'present',label:'Présentation · VSync',thread:'Display compositor · Écran',input:'Frame composée et échéance de rafraîchissement.',work:'Soumission au système de présentation, puis affichage au rythme de l’écran.',output:'Pixels visibles à l’écran.',hint:'Si la frame arrive trop tard, l’image précédente peut rester visible.',lane:'display' }
];
type Scenario = { id: ScenarioId; title: string; text: string; code: string; active: StageId[]; ms: Partial<Record<StageId,number>>; explanation: Partial<Record<StageId,string>> };
const scenarios: Scenario[] = [
  { id:'geometry',title:'Modifier la largeur',text:'La géométrie change : Style, Layout, Paint et tuiles concernées sont mis à jour.',code:'card.style.width = "420px";',active:['input','js','style','layout','paint','raster','commit','composite','present'],ms:{input:.3,js:1.8,style:1.2,layout:4.7,paint:2.6,raster:2,commit:.4,composite:.8},explanation:{layout:'La largeur change les contraintes de mise en page : les dimensions et positions dépendantes sont recalculées.',paint:'La géométrie modifiée change les zones graphiques à repeindre.'} },
  { id:'color',title:'Modifier la couleur',text:'Le style et les pixels changent, mais la géométrie reste identique.',code:'card.style.backgroundColor = "#f59e0b";',active:['input','js','style','paint','raster','commit','composite','present'],ms:{input:.3,js:1.2,style:1.1,paint:2.4,raster:1.9,commit:.4,composite:.8},explanation:{layout:'La couleur ne modifie ni la taille ni la position des boîtes : Layout non requis.',paint:'La nouvelle couleur modifie les commandes graphiques à produire.'} },
  { id:'transform',title:'Animer transform',text:'Une couche déjà préparée peut être déplacée par le compositeur sans nouvelle peinture.',code:'transform: translateX(24px);',active:['composite','present'],ms:{composite:.7},explanation:{input:'Aucun nouvel événement utilisateur n’est requis pendant cette animation.',js:'Une animation CSS peut progresser sans callback JavaScript à chaque frame.',style:'Dans ce chemin favorable, les valeurs animées sont traitées par le compositeur.',layout:'transform ne change pas les dimensions ni la place occupée dans le flux.',paint:'Le contenu de la couche ne change pas : aucun nouvel enregistrement Paint.',raster:'Les tuiles déjà rasterisées sont réutilisées.',commit:'Aucune nouvelle mise à jour du layer tree n’est requise pour cette frame.'} },
  { id:'blocking',title:'JavaScript bloquant',text:'Une tâche synchrone retarde les étapes de rendu qui dépendent du Main Thread.',code:'heavySyncWork(); // tâche longue',active:['input','js','style','layout','paint','raster','commit','composite','present'],ms:{input:.4,js:20,style:.8,layout:3.2,paint:2.1,raster:2,commit:.4,composite:.8},explanation:{js:'La tâche synchrone monopolise le Main Thread. Les travaux de rendu qui en dépendent attendent sa fin.'} }
];
const skipped: Partial<Record<StageId,string>> = {
  input:'Pas de nouvel événement utilisateur pour cette mise à jour.',
  js:'Le chemin peut avancer sans JavaScript sur le Main Thread.',
  style:'Aucun style calculé affecté ne doit être recalculé.',
  layout:'La géométrie des éléments reste identique.',
  paint:'Aucun nouveau contenu graphique n’est nécessaire.',
  raster:'Les tuiles déjà rasterisées sont réutilisées.',
  commit:'Aucune nouvelle mise à jour de l’arbre de couches.',
  composite:'Aucune nouvelle composition à cette étape.',
  present:'La présentation suit le cycle de rafraîchissement de l’écran.'
};
const colors: Record<string,string> = {
  main:'border-indigo-200 bg-indigo-50 text-indigo-800',
  raster:'border-cyan-200 bg-cyan-50 text-cyan-800',
  gpu:'border-emerald-200 bg-emerald-50 text-emerald-800',
  display:'border-slate-300 bg-slate-100 text-slate-700'
};
const nodes = [
  {id:'document',tag:'#document',name:'Document',depth:0,selector:'document',box:'Viewport · 1280 × 720',style:'Racine du document',paint:'Point de départ de la scène',layer:'Root'},
  {id:'body',tag:'body',name:'Body',depth:1,selector:'body',box:'x: 0 · y: 0 · 1280 × 720',style:'font-family: system-ui; color: #172033',paint:'Fond général et contenu',layer:'Root'},
  {id:'header',tag:'header',name:'Navigation',depth:2,selector:'.site-header',box:'x: 24 · y: 20 · 1232 × 56',style:'display: flex; align-items: center',paint:'Fond, bordure, logo et liens',layer:'Root'},
  {id:'heading',tag:'h1',name:'Titre principal',depth:2,selector:'.hero-title',box:'x: 48 · y: 112 · 640 × 52',style:'font-size: 32px; font-weight: 700',paint:'Glyphes et couleur du texte',layer:'Root'},
  {id:'card',tag:'article',name:'Carte de contenu',depth:2,selector:'.content-card',box:'x: 48 · y: 196 · 760 × 300',style:'display: grid; gap: 20px; border-radius: 16px',paint:'Surface, image, texte et ombre',layer:'Content'},
  {id:'action',tag:'button',name:'Bouton d’action',depth:3,selector:'.primary-action',box:'x: 540 · y: 418 · 148 × 40',style:'background: #25324a; color: white',paint:'Fond, bordure et libellé',layer:'Content'}
];
const artifacts = [
  ['DOM + CSSOM','Structure et règles','style'],['Styles calculés','Cascade résolue','style'],['Fragments Layout','Boîtes et positions','layout'],['Paint records','Commandes graphiques','paint'],['Raster tiles','Tuiles en pixels','raster'],['Layer tree','Couches et propriétés','commit'],['CompositorFrame','Scène composée','composite'],['Pixels affichés','Présentation VSync','present']
] as const;

export const FrameCalculationLab: React.FC = () => {
  const [view, setView] = useState<'capture' | 'guide'>('capture');
  const [scenarioId,setScenarioId] = useState<ScenarioId>('geometry');
  const [hz,setHz] = useState<Hz>(60);
  const [stageId,setStageId] = useState<StageId>('js');
  const [nodeId,setNodeId] = useState('card');
  const [playing,setPlaying] = useState(false);
  const scenario = scenarios.find(s=>s.id===scenarioId)!;
  const activeStages = useMemo(()=>stages.filter(s=>scenario.active.includes(s.id)),[scenario]);
  const stage = stages.find(s=>s.id===stageId)!;
  const node = nodes.find(n=>n.id===nodeId)!;
  const budget = 1000/hz;
  const mainMs = (['input','js','style','layout','paint'] as StageId[]).reduce((a,id)=>a+(scenario.ms[id]??0),0);
  const rasterMs = scenario.ms.raster??0;
  const gpuMs = (scenario.ms.commit??0)+(scenario.ms.composite??0);
  const onTime = mainMs<=budget;
  const active = scenario.active.includes(stage.id);
  useEffect(()=>{
    if(!playing)return;
    const timer=window.setTimeout(()=>{
      const i=activeStages.findIndex(s=>s.id===stageId);
      setStageId(activeStages[(i+1)%activeStages.length].id);
    },1100);
    return ()=>window.clearTimeout(timer);
  },[playing,activeStages,stageId]);
  const choose=(id:ScenarioId)=>{
    const next=scenarios.find(s=>s.id===id)!;
    setScenarioId(id);setPlaying(false);setStageId(next.active[0]);
  };
  const selectNode=(id:string)=>setNodeId(id);
  const nodeRing=(id:string)=>nodeId===id?'ring-2 ring-sky-500 ring-offset-2':'';

  return <div className="space-y-4"><div data-frame-capture-ui="true" className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2"><button type="button" onClick={() => setView('capture')} aria-pressed={view === 'capture'} className={"rounded-lg px-4 py-2 text-xs font-semibold " + (view === 'capture' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50')}>Capture réelle</button><button type="button" onClick={() => setView('guide')} aria-pressed={view === 'guide'} className={"rounded-lg px-4 py-2 text-xs font-semibold " + (view === 'guide' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50')}>Laboratoire pédagogique</button></div>{view === 'capture' ? <RealFrameCapture /> : <section aria-labelledby="frame-calc-heading" className="space-y-6">
    <header className="rounded-2xl border border-slate-200 bg-white p-5 md:p-7 space-y-5">
      <div className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-5">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-sky-700"><span className="h-2 w-2 rounded-full bg-sky-500"/>Browser rendering · Frame laboratory</div>
          <h2 id="frame-calc-heading" className="font-display text-2xl md:text-3xl font-bold text-slate-950 mt-2">Comment le navigateur construit une frame</h2>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">Suivez une mise à jour visuelle depuis le JavaScript jusqu’aux pixels présentés. Choisissez un scénario, avancez étape par étape et inspectez les artefacts du moteur.</p>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div><div className="text-[11px] font-semibold text-slate-500 mb-1.5">Rafraîchissement écran</div><div className="flex rounded-lg border border-slate-200 bg-slate-50 p-1">{([60,120,144] as Hz[]).map(rate=><button key={rate} type="button" onClick={()=>setHz(rate)} aria-pressed={hz===rate} className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold ${hz===rate?'bg-slate-900 text-white shadow-sm':'text-slate-600 hover:bg-white'}`}>{rate} Hz</button>)}</div></div>
          <div className="rounded-lg bg-slate-950 text-white px-4 py-2.5 min-w-32"><div className="text-[10px] uppercase tracking-wider text-slate-400">Budget VSync</div><div className="font-mono text-lg font-bold tabular-nums">{budget.toFixed(2)} ms</div></div>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[['Main Thread',mainMs,'ms',onTime?'Sous le budget principal':'Dépasse le budget principal'],['Raster workers',rasterMs,'ms','Piste séparée'],['Compositor & GPU',gpuMs,'ms','Commit + composition']].map(([label,value,unit,desc])=><div key={label} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5"><div className="text-[11px] text-slate-500 font-semibold">{label}</div><div className="font-mono text-xl font-bold text-slate-900 mt-1">{Number(value).toFixed(1)} {unit}</div><div className={`text-[11px] mt-1 font-medium ${label==='Main Thread'?(onTime?'text-emerald-700':'text-rose-700'):'text-slate-500'}`}>{desc}</div></div>)}
      </div>
      <div className={`rounded-xl border p-3.5 flex items-start gap-3 ${onTime?'border-emerald-200 bg-emerald-50/70':'border-rose-200 bg-rose-50/70'}`}>
        {onTime?<CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700 mt-0.5"/>:<AlertCircle className="h-5 w-5 shrink-0 text-rose-700 mt-0.5"/>}
        <div><div className={`text-sm font-bold ${onTime?'text-emerald-900':'text-rose-900'}`}>{onTime?'Le Main Thread reste dans son budget indicatif.':'Le Main Thread dépasse le budget de rafraîchissement.'}</div><p className={`text-xs mt-1 leading-relaxed ${onTime?'text-emerald-800':'text-rose-800'}`}>Rasterisation et composition sont des pistes distinctes qui peuvent se chevaucher. Ces durées sont pédagogiques, non mesurées sur votre machine.</p></div>
      </div>
    </header>

    <section className="rounded-2xl border border-slate-200 bg-white p-5 md:p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">01 · Choisir une modification</p><h3 className="font-display text-lg font-bold text-slate-900 mt-1">La propriété modifiée détermine le chemin de rendu</h3><p className="text-xs text-slate-500 mt-1">Chaque scénario active ou évite certaines étapes du pipeline.</p></div>
        <div className="flex gap-2"><button type="button" onClick={()=>setPlaying(v=>!v)} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800">{playing?<Pause className="h-3.5 w-3.5"/>:<Play className="h-3.5 w-3.5"/>}{playing?'Pause':'Parcourir les étapes'}</button><button type="button" onClick={()=>{setPlaying(false);setStageId(scenario.active[0]);}} aria-label="Réinitialiser la progression" className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"><RotateCcw className="h-4 w-4"/></button></div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">{scenarios.map(s=><button key={s.id} type="button" onClick={()=>choose(s.id)} aria-pressed={s.id===scenarioId} className={`text-left rounded-xl border p-4 ${s.id===scenarioId?'border-sky-500 bg-sky-50/80 ring-2 ring-sky-100':'border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-white'}`}><div className="flex justify-between gap-2"><span className="text-xs font-bold text-slate-900">{s.title}</span>{s.id===scenarioId&&<CheckCircle2 className="h-4 w-4 text-sky-700 shrink-0"/>}</div><p className="text-[11px] text-slate-600 mt-2 leading-relaxed">{s.text}</p></button>)}</div>
      <div className="rounded-xl bg-slate-950 px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2"><span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Mutation étudiée</span><code className="text-xs sm:text-sm text-sky-300 font-mono overflow-x-auto">{scenario.code}</code></div>
    </section>

    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      <section className="xl:col-span-8 rounded-2xl border border-slate-200 bg-white p-5 md:p-6 space-y-5">
        <div className="flex items-end justify-between gap-2"><div><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">02 · Pipeline de construction</p><h3 className="font-display text-lg font-bold text-slate-900 mt-1">De la mutation à la frame présentée</h3></div><span className="text-[11px] text-slate-500">{activeStages.length} étapes actives / 9</span></div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">{stages.map(s=>{
          const isActive=scenario.active.includes(s.id),selected=stageId===s.id,ms=scenario.ms[s.id];
          return <button key={s.id} type="button" onClick={()=>{setPlaying(false);setStageId(s.id);}} aria-pressed={selected} className={`text-left rounded-xl border p-3 transition-all ${selected?'border-slate-900 bg-white ring-2 ring-slate-200 shadow-sm':isActive?colors[s.lane]:'border-dashed border-slate-200 bg-slate-50/60 opacity-70 hover:opacity-100'}`}>
            <div className="flex justify-between items-center"><span className="font-mono text-[10px] text-slate-500">0{stages.indexOf(s)+1}</span><span className={`h-2 w-2 rounded-full ${isActive?'bg-current':'bg-slate-300'}`}/></div>
            <div className="text-xs font-bold text-slate-900 mt-2">{s.label}</div><div className="text-[10px] text-slate-500 mt-1">{s.thread}</div>
            <div className="mt-2 flex justify-between gap-2"><span className={`text-[10px] font-semibold ${isActive?'text-slate-700':'text-slate-400'}`}>{isActive?'Exécutée':'Étape évitée'}</span><span className="font-mono text-[10px] text-slate-600">{ms!==undefined?`${ms.toFixed(1)} ms`:s.id==='present'?'VSync':'—'}</span></div>
          </button>;
        })}</div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div className="flex items-center justify-between gap-3"><div><p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Pistes d’exécution</p><h4 className="text-sm font-bold text-slate-900 mt-1">Les threads ne travaillent pas tous en série</h4></div><span className="inline-flex items-center gap-1 text-[10px] text-slate-500"><Clock3 className="h-3.5 w-3.5"/>Durées indicatives</span></div>
          {([{label:'Main Thread',ids:['input','js','style','layout','paint'] as StageId[],total:mainMs,color:'bg-indigo-500'},{label:'Raster workers',ids:['raster'] as StageId[],total:rasterMs,color:'bg-cyan-500'},{label:'Compositor / GPU',ids:['commit','composite'] as StageId[],total:gpuMs,color:'bg-emerald-500'}]).map(l=><div key={l.label} className="space-y-1.5"><div className="flex justify-between text-[11px]"><span className="font-semibold text-slate-700">{l.label}</span><span className="font-mono text-slate-600">{l.total.toFixed(1)} ms</span></div><div className="h-3 rounded-full bg-white border border-slate-200 overflow-hidden"><div className={`h-full rounded-full ${l.color}`} style={{width:`${Math.min(100,l.total/Math.max(budget,mainMs,rasterMs,gpuMs,1)*100)}%`}}/></div><div className="flex flex-wrap gap-1.5">{l.ids.filter(id=>scenario.active.includes(id)).map(id=><span key={id} className="rounded-md bg-white border border-slate-200 px-2 py-1 text-[10px] text-slate-600">{stages.find(s=>s.id===id)?.label}</span>)}</div></div>)}
          <p className="text-[11px] leading-relaxed text-slate-500 border-t border-slate-200 pt-2">Les pistes Main Thread, raster workers et compositeur sont séparées. Des tâches peuvent se chevaucher : ces barres comparent les charges, elles ne constituent pas un chronogramme exact.</p>
        </div>
      </section>

      <aside className="xl:col-span-4 rounded-2xl border border-slate-200 bg-white p-5 space-y-4 xl:sticky xl:top-24">
        <div className="flex justify-between gap-3"><div><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Inspecteur d’étape</p><h3 className="font-display text-lg font-bold text-slate-900 mt-1">{stage.label}</h3></div><span className={`rounded-lg px-2 py-1 text-[10px] font-bold ${active?'bg-emerald-50 text-emerald-700':'bg-slate-100 text-slate-500'}`}>{active?'ACTIVE':'ÉVITÉE'}</span></div>
        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3"><div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Thread / processus</div><div className="text-xs font-bold text-slate-900 mt-1">{stage.thread}</div><div className="text-[10px] text-slate-500 mt-2">Durée pédagogique</div><div className="font-mono text-lg font-bold text-slate-900 mt-0.5">{scenario.ms[stage.id]!==undefined?`${scenario.ms[stage.id]!.toFixed(1)} ms`:'Non exécutée'}</div></div>
        <div className="space-y-3"><div><div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Entrée</div><p className="text-xs leading-relaxed text-slate-700 mt-1">{stage.input}</p></div><div className="border-t border-slate-100 pt-3"><div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Traitement interne</div><p className="text-xs leading-relaxed text-slate-700 mt-1">{stage.work}</p></div><div className="border-t border-slate-100 pt-3"><div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Sortie</div><p className="text-xs leading-relaxed text-slate-700 mt-1">{stage.output}</p></div></div>
        <div className="rounded-lg border border-sky-100 bg-sky-50/70 p-3"><div className="text-[10px] font-bold uppercase tracking-wider text-sky-800">{active?'Dans ce scénario':'Pourquoi cette étape est évitée'}</div><p className="text-xs text-sky-900 leading-relaxed mt-1">{scenario.explanation[stage.id]??(active?stage.hint:skipped[stage.id]??stage.hint)}</p></div>
        <button type="button" onClick={()=>setStageId(activeStages[(activeStages.findIndex(s=>s.id===stageId)+1)%activeStages.length].id)} className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Étape active suivante <ChevronRight className="h-3.5 w-3.5"/></button>
      </aside>
    </div>

    <section className="rounded-2xl border border-slate-200 bg-white p-5 md:p-6 space-y-4">
      <div><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">03 · Artefacts produits</p><h3 className="font-display text-lg font-bold text-slate-900 mt-1">Ce qui circule entre les étapes</h3><p className="text-xs text-slate-500 mt-1">Sélectionnez un artefact pour ouvrir l’étape qui le produit ou le prépare.</p></div>
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2">{artifacts.map(([name,info,id],i)=><button key={name} type="button" onClick={()=>setStageId(id)} className={`rounded-lg border p-3 text-left min-w-0 ${id===stageId?'border-sky-500 bg-sky-50 ring-1 ring-sky-100':'border-slate-200 bg-slate-50/70 hover:bg-white'}`}><div className="font-mono text-[10px] text-slate-400">0{i+1}</div><div className="text-[11px] font-bold text-slate-800 mt-2">{name}</div><div className="text-[10px] text-slate-500 mt-1">{info}</div></button>)}</div>
      <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 flex items-start gap-2.5"><AlertCircle className="h-4 w-4 text-amber-700 mt-0.5 shrink-0"/><p className="text-xs text-amber-900 leading-relaxed">Le DOM et le CSSOM ne sont pas reconstruits intégralement à chaque frame. Ils restent disponibles ; le navigateur invalide puis recalcule seulement les styles, la géométrie ou les zones graphiques qui doivent changer.</p></div>
    </section>

    <section className="rounded-2xl border border-slate-200 bg-white p-5 md:p-6 space-y-5">
      <div><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">04 · Structure et résultat</p><h3 className="font-display text-lg font-bold text-slate-900 mt-1">De l’arbre DOM à la scène affichée</h3><p className="text-xs text-slate-500 mt-1">Cliquez un nœud du DOM pour retrouver sa représentation et inspecter ses propriétés.</p></div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 space-y-3">
          <div className="rounded-xl border border-slate-200 overflow-hidden"><div className="bg-slate-50 border-b border-slate-200 px-3 py-2.5 flex justify-between"><span className="text-xs font-bold text-slate-800">Arbre DOM simplifié</span><span className="text-[10px] text-slate-500 font-mono">6 nœuds</span></div><div className="p-2 space-y-1">{nodes.map(n=><button key={n.id} type="button" onClick={()=>selectNode(n.id)} aria-pressed={nodeId===n.id} className={`w-full flex items-center gap-2 rounded-md px-2 py-2 text-left ${nodeId===n.id?'bg-sky-50 text-sky-900':'text-slate-600 hover:bg-slate-50'}`} style={{paddingLeft:`${8+n.depth*15}px`}}><span className="font-mono text-[10px] text-slate-400">{n.tag}</span><span className="text-[11px] font-semibold truncate">{n.name}</span></button>)}</div></div>
          <div className="rounded-xl border border-slate-200 p-3 space-y-3"><div className="flex justify-between gap-2"><span className="text-xs font-bold text-slate-900">Inspecteur du nœud</span><span className="font-mono text-[10px] text-sky-700">{node.tag}</span></div><div><div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Sélecteur</div><code className="text-xs text-slate-800">{node.selector}</code></div><div><div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Boîte / géométrie</div><p className="text-[11px] text-slate-700 mt-1">{scenarioId==='geometry'&&node.id==='card'?'x: 48 · y: 196 · 760 × 340 (après recalcul)':node.box}</p></div><div><div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Style calculé</div><p className="text-[11px] text-slate-700 mt-1">{node.style}</p></div><div><div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Paint / couche</div><p className="text-[11px] text-slate-700 mt-1">{node.paint}</p><p className="text-[10px] text-slate-500 mt-1">Layer : {node.layer}</p></div></div>
        </div>
        <div className="lg:col-span-8">
          <div className="rounded-xl border border-slate-300 overflow-hidden bg-slate-100">
            <div className="h-9 bg-slate-900 flex items-center gap-1.5 px-3"><span className="h-2.5 w-2.5 rounded-full bg-rose-400"/><span className="h-2.5 w-2.5 rounded-full bg-amber-300"/><span className="h-2.5 w-2.5 rounded-full bg-emerald-400"/><div className="ml-3 flex-1 max-w-sm rounded-md bg-white/10 px-3 py-1 text-[10px] text-slate-300 font-mono">https://example.local/frame</div><span className="text-[10px] text-slate-400 hidden sm:inline">Aperçu de la frame</span></div>
            <div className={`p-4 sm:p-6 bg-[#f7f8fb] min-h-[340px] ${nodeId==='document'||nodeId==='body'?'ring-2 ring-sky-500 ring-offset-2':''}`}>
              <button type="button" onClick={()=>selectNode('header')} className={`w-full rounded-xl border border-slate-200 bg-white px-4 py-3 flex items-center justify-between gap-3 text-left ${nodeRing('header')}`}><span className="font-display text-sm font-bold text-slate-900">Northstar</span><span className="hidden sm:flex items-center gap-4 text-[10px] text-slate-500"><span>Overview</span><span>Components</span><span>Guides</span></span><span className="text-[10px] font-semibold text-sky-700">Preview</span></button>
              <div className="mt-6 max-w-3xl mx-auto">
                <button type="button" onClick={()=>selectNode('heading')} className={`block text-left rounded-lg px-2 py-1 ${nodeRing('heading')}`}><span className="text-[10px] uppercase tracking-[0.16em] font-bold text-sky-700">Rendering fundamentals</span><span className="block font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 mt-2">From structure to pixels.</span></button>
                <div className={`mt-5 w-full rounded-2xl border p-4 sm:p-5 shadow-sm ${nodeRing('card')} ${scenarioId==='color'?'bg-amber-50 border-amber-200':'bg-white border-slate-200'}`}>
                  <button type="button" onClick={()=>selectNode('card')} className="w-full flex flex-col sm:flex-row gap-4 items-start text-left"><div className="w-full sm:w-36 h-24 rounded-xl bg-gradient-to-br from-sky-200 via-indigo-200 to-violet-300 shrink-0 flex items-center justify-center"><Layers className="h-8 w-8 text-slate-700/70"/></div><div className="min-w-0 flex-1"><div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Frame / 001</div><div className="font-display text-base font-bold text-slate-900 mt-1">A composable scene</div><p className="text-xs text-slate-500 mt-1 leading-relaxed">Chaque étape transforme ou réutilise un artefact avant la présentation de l’image.</p></div></button>
                  <button type="button" onClick={()=>selectNode('action')} className={`mt-3 rounded-lg bg-slate-900 text-white px-3 py-2 text-[10px] font-bold hover:bg-slate-700 ${nodeRing('action')}`} style={{transform:scenarioId==='transform'?'translateX(18px)':'none'}}>Inspect frame <ChevronRight className="inline h-3 w-3 ml-1"/></button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-4">{['DOM','Styles','Layout'].map((label,i)=><button key={label} type="button" onClick={()=>selectNode(i===0?'document':i===1?'body':'card')} className="rounded-xl border border-slate-200 bg-white p-3 text-left hover:border-sky-300"><div className="text-[10px] font-mono text-slate-400">0{i+1}</div><div className="text-xs font-bold text-slate-800 mt-1">{label}</div></button>)}</div>
              </div>
            </div>
          </div>
          <p className="text-[10px] leading-relaxed text-slate-500 mt-2">Aperçu pédagogique : il illustre les liens entre nœuds et zones visibles, sans prétendre reproduire le DOM interne ou les couches exactes de Chromium.</p>
        </div>
      </div>
    </section>
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 flex items-start gap-3"><Monitor className="h-4 w-4 text-slate-500 mt-0.5 shrink-0"/><p className="text-[11px] text-slate-600 leading-relaxed">Le modèle est volontairement simplifié : les détails varient selon le navigateur, la plateforme, le contenu et le chemin de rendu. Il montre les dépendances entre étapes, pas un ordonnancement unique garanti pour toutes les frames.</p></div>
  </section> : null}</div>;
};
