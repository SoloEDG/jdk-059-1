import { Aperture, Clapperboard, FlaskConical } from 'lucide-react';
import { useFilterStudio } from './useFilterStudio';
import { CurvePanel, FilterPanel, RequirementPanel } from './FilterPanel';
import { FeasibilityPanel, ShowStrip, StrokeGallery } from './ShowPanels';
import { PairPanel, PlanPanel, TrialPanel } from './PlanPanels';
import '../styles.css';

export function FilterStudio() {
  const studio = useFilterStudio();
  return <main className="filter-studio">
    <header className="studio-head">
      <div className="studio-mark"><Aperture size={22} aria-hidden="true"/></div>
      <div>
        <p className="eyebrow">F I L T E R &nbsp; T H E R M A L &nbsp; R E H E A R S A L</p>
        <h1>滤片热排练 <span>连续放映 · 变色筛选</span></h1>
      </div>
      <div className="studio-meta">
        <FlaskConical size={16} aria-hidden="true"/>
        <span>{studio.filter.name} · {studio.filter.serial}</span>
        <span className={studio.computing ? 'busy' : 'idle'}>{studio.computing ? '复算中…' : (studio.analysis ? studio.analysis.scenesTotal + ' 场已判定' : '')}</span>
        <a className="subtle back-link" href="./"><Clapperboard size={15}/>回到演出台</a>
      </div>
    </header>
    <div className="studio-grid">
      <div className="studio-left">
        <FilterPanel studio={studio}/>
        <RequirementPanel studio={studio}/>
        <FeasibilityPanel studio={studio}/>
      </div>
      <div className="studio-center">
        <ShowStrip studio={studio}/>
        <TrialPanel studio={studio}/>
        <PairPanel studio={studio}/>
        <PlanPanel studio={studio}/>
      </div>
      <div className="studio-right">
        <CurvePanel studio={studio}/>
        <StrokeGallery studio={studio}/>
      </div>
    </div>
    <p className="studio-status" role="status">{studio.message || '调整吸收曲线或提示区间，右侧场次与下方方案会随参数区间重算。'}</p>
  </main>;
}
