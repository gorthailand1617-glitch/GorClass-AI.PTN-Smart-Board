import { ExternalLink, FlaskConical, X } from 'lucide-react';

export interface VirtualLabEntry {
  id: string;
  category: 'science' | 'math' | 'career_tech';
  title: string;
  subtitle: string;
  url: string;
  mode: 'embed' | 'browser';
}

export const VIRTUAL_LAB_CATALOG: ReadonlyArray<VirtualLabEntry> = [
  {
    id: 'phet-circuit',
    category: 'science',
    title: 'PhET: วงจรไฟฟ้ากระแสตรง (DC)',
    subtitle: 'ต่อวงจรหลอดไฟ แบตเตอรี่ สวิตช์ และวัดกระแส/แรงดันเสมือนจริง',
    url: 'https://phet.colorado.edu/sims/html/circuit-construction-kit-dc/latest/circuit-construction-kit-dc_th.html',
    mode: 'embed',
  },
  {
    id: 'phet-forces',
    category: 'science',
    title: 'PhET: แรงและการเคลื่อนที่',
    subtitle: 'ทดลองดึงเชือก แรงเสียดทาน และความเร่ง',
    url: 'https://phet.colorado.edu/sims/html/forces-and-motion-basics/latest/forces-and-motion-basics_th.html',
    mode: 'embed',
  },
  {
    id: 'phet-states',
    category: 'science',
    title: 'PhET: สถานะของสสาร',
    subtitle: 'จำลองโมเลกุลของแข็ง ของเหลว แก๊ส เมื่อเพิ่ม/ลดความร้อน',
    url: 'https://phet.colorado.edu/sims/html/states-of-matter-basics/latest/states-of-matter-basics_th.html',
    mode: 'embed',
  },
  {
    id: 'phet-fractions',
    category: 'math',
    title: 'PhET: สร้างเศษส่วน (Fractions)',
    subtitle: 'ลากชิ้นส่วนวงกลม/แท่งเพื่อฝึกเทียบเศษส่วนอย่างสนุก',
    url: 'https://phet.colorado.edu/sims/html/build-a-fraction/latest/build-a-fraction_th.html',
    mode: 'embed',
  },
  {
    id: 'geogebra-graph',
    category: 'math',
    title: 'GeoGebra: กราฟ & สมการ 2 มิติ',
    subtitle: 'พล็อตกราฟเส้นตรง พาราโบลา และเรขาคณิตแบบโต้ตอบ',
    url: 'https://www.geogebra.org/graphing',
    mode: 'embed',
  },
  {
    id: 'geogebra-geometry',
    category: 'math',
    title: 'GeoGebra: เรขาคณิตสร้างรูป',
    subtitle: 'สร้างสามเหลี่ยม วงกลม วัดมุม และพิสูจน์ทฤษฎีบท',
    url: 'https://www.geogebra.org/geometry',
    mode: 'embed',
  },
  {
    id: 'scratch-ide',
    category: 'career_tech',
    title: 'Scratch: เขียนโค้ดบล็อก',
    subtitle: 'วิทยาการคำนวณและสร้างเกม/แอนิเมชันเบื้องต้น',
    url: 'https://scratch.mit.edu/projects/editor/',
    mode: 'browser',
  },
  {
    id: 'tinkercad-home',
    category: 'career_tech',
    title: 'Tinkercad: ออกแบบ 3D & วงจร',
    subtitle: 'การงานอาชีพ/เทคโนโลยี ออกแบบโมเดล 3 มิติและ Arduino',
    url: 'https://www.tinkercad.com/',
    mode: 'browser',
  },
];

interface VirtualLabPickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelectLab: (lab: VirtualLabEntry) => void;
}

export function VirtualLabPickerModal({
  open,
  onClose,
  onSelectLab,
}: VirtualLabPickerModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-line bg-paper p-5 text-ink shadow-2xl">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-ink" />
            <div>
              <h3 className="font-display text-lg font-extrabold text-ink">
                คลังสื่อ Virtual Lab & แบบจำลองโต้ตอบ
              </h3>
              <p className="text-xs text-muted">
                กดเลือกเพื่อวางห้องทดลองเสมือน (PhET, GeoGebra, Scratch, Tinkercad) ลงบนกระดานทันที
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดคลัง Virtual Lab"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-white text-ink hover:bg-line/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {VIRTUAL_LAB_CATALOG.map((lab) => (
            <button
              key={lab.id}
              type="button"
              onClick={() => {
                onSelectLab(lab);
                onClose();
              }}
              className="flex flex-col items-start justify-between gap-1.5 rounded-2xl border border-line bg-white p-3.5 text-left transition hover:border-ink hover:bg-mint-soft/40"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="rounded-full bg-paper px-2 py-0.5 text-[10px] font-bold text-muted">
                  {lab.category === 'science'
                    ? 'วิทยาศาสตร์'
                    : lab.category === 'math'
                      ? 'คณิตศาสตร์'
                      : 'การงาน/เทคโนโลยี'}
                </span>
                <ExternalLink className="h-3.5 w-3.5 text-muted" />
              </div>
              <div className="font-display text-sm font-bold text-ink">{lab.title}</div>
              <div className="text-[11px] text-muted">{lab.subtitle}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
