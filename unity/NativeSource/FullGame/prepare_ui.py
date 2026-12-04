from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from PIL import Image
root=Path(__file__).resolve().parents[2]
out=root/'Assets/FullGame'
font=TTFont(Path(__file__).with_name('NotoSansSC-Regular.otf'))
s=subset.Subsetter()
s.populate(text=''.join(p.read_text(encoding='utf-8') for p in out.glob('*.cs'))+''.join(chr(i) for i in range(32,127)))
s.subset(font)
font.save(out/'RallyUI.otf')
for path in (root/'OriginalWeb/dist/assets/course-covers').glob('*.webp'):
    Image.open(path).convert('RGB').save(out/(path.stem+'_cover.jpg'),quality=92)

