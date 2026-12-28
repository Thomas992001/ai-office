// Every drawing in the room, made with one pen: even dark lines, small faces,
// plenty of white. Constant markup only, so nothing typed ever ends up here.
import {tr,raw} from './util.js'
const ink='#2a3247',rose='#ffc9b5',tan='#ff9a62'
// l draws on something light, w stands on the page itself, s is a filled shape.
const l=(d,c='')=>`<path class="zl${c&&' '+c}" d="${d}"/>`
const w=d=>l(d,'zw')
const f=(d,c)=>`<path d="${d}" fill="${c}"/>`
const s=(d,c='#fff',k='')=>`<path class="zs${k&&' '+k}" d="${d}" fill="${c}"/>`
const o=(x,y,rx,ry=rx,c=ink,t='')=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}"${t&&` transform="${t}"`}/>`
const so=(x,y,rx,ry=rx,c='#fff')=>`<ellipse class="zs" cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}"/>`
const both=x=>x+`<g transform="matrix(-1 0 0 1 120 0)">${x}</g>`
const pairAt68=x=>x+`<g transform="matrix(-1 0 0 1 136 0)">${x}</g>`
const at=(x,y,k,b)=>`<g transform="translate(${x} ${y}) scale(${k})">${b}</g>`
const svg=(vw,vh,b,cls='',size)=>raw(`<svg class="${cls}" viewBox="0 0 ${vw} ${vh}"${size?` width="${size}" height="${Math.round(size*vh/vw)}"`:''} aria-hidden="true">${b}</svg>`)

// ---- The office cat. Its eyes come in three states, the page picks one by
// class. Draw another animal here and every page shows that one instead.
const fur='#ffd39a',mark='#f0a35e',round='M60 36C85 36 101 51 101 71C101 90 84 100 60 100C36 100 19 90 19 71C19 51 35 36 60 36Z'
const eyes3='<g class="ze">'+both(o(42,69,3.3,4.1))+'</g><g class="zn">'+both(l('M35.5 69.5C38.5 73.5 45 73.5 48 69.5'))+'</g><g class="zg">'+both(l('M35.5 71C38 65.8 45.5 65.8 48 71'))+'</g>'
const stripe=d=>`<path d="${d}" fill="none" stroke="${mark}" stroke-width="4.6" stroke-linecap="round"/>`
const head=(mouth=1)=>both(s('M21.5 60C17.5 45 18 28.5 22 23C24.8 20 40 29.5 48.5 38.5',fur)+f('M25.5 33C25 40 25.5 46.5 27 52C30 47.5 34 44 38.5 41.2C34.5 37.5 30 34.7 25.5 33Z',rose))+f(round,fur)+
 stripe('M60 39.5V50M49.5 41.5L51 49M70.5 41.5L69 49')+both(stripe('M21.5 67L28.5 68.3M22.5 77L28.8 76.2'))+o(60,85.5,18,11.5,'#fff')+l(round)+both(o(34,81,5,2.9,rose))+eyes3+
 f('M56.6 76.5C58 75.6 62 75.6 63.4 76.5C63.1 78.7 61.6 80.1 60 80.1C58.4 80.1 56.9 78.7 56.6 76.5Z',ink)+(mouth?l('M54.5 82.5C55.5 85.3 59.3 85.3 60 82.8C60.7 85.3 64.5 85.3 65.5 82.5'):'')
const tail=(()=>{
 const t='M98 151C123 154 145 141 144.5 118C144 102 130 95.5 121.5 102.5C116 107.5 120 116 126.5 114C130 113 132 115 132 119C132 131 117 139.5 99 138'
 return s(t,fur)+stripe('M137.6 131.5L130 127M124 141.5L119 134.5')+l(t)
})()
const paw=x=>s(`M${x-10} 113C${x-12} 98 ${x-8} 90 ${x} 90C${x+8} 90 ${x+12} 98 ${x+10} 113`)+l(`M${x-3.2} 113V106.5M${x+3.2} 113V106.5`)
const nap='M178 74C188 92 178 107 156 107H113C103 107 101 95.5 111 95C124 94.5 138 97.5 151 96C162 94.5 168 87 167 78'
const poses={
 head:[120,104,head()],
 sit:[160,146,at(-3,-11,1,`<g class="zk">${tail}</g>`)+s('M44 84C35 101 31 117 32 130C32.6 139.5 38 144 47 144H89C98 144 103.4 139.5 104 130C105 117 101 101 92 84',fur)+f('M55 98C48 110 47 128 52 143H84C89 128 88 110 81 98Z','#fff')+pairAt68(s('M50 144C48.5 133.5 63.5 133.5 62 144'))+at(8,0,1,head())],
 nap:[200,109,s('M40 101C22 101 16 84 27 66C42 42 76 27 114 30C152 33 178 55 180 80C181 94 172 101 158 101Z',fur)+stripe('M112 34L110.5 45M128 36.5L124.5 47.5M143 42.5L137.5 52.5')+l('M152 58C133 58 123 71 126 86')+s(nap,fur)+stripe('M170.5 101L164.5 93.5M152 106L150.5 97.8')+l(nap)+at(2,18,.86,head())],
 peek:[120,108,head()+at(0,-6,1,paw(24)+paw(96))],
 mail:[120,113,head(0)+s('M36 84H84C86.5 84 88 85.5 88 88V108C88 110.5 86.5 112 84 112H36C33.5 112 32 110.5 32 108V88C32 85.5 33.5 84 36 84Z')+l('M33.5 86L56 100.5C58.5 102 61.5 102 64 100.5L86.5 86')+o(60,102,4.6,4.6,tan)],
 look:[126,114,head()+l('M93 84L106 98')+so(79,69,19,19,'#eaf1ff')+o(79,69,6.2,7.7)+o(76.8,65.8,1.9,1.9,'#fff')+l('M66.5 61C68.5 57.5 71 55.5 74.5 54.5')+s('M97 113C95 101 99 92 107 92C115 92 119 101 117 113')+l('M103.8 113V106.5M110.2 113V106.5')],
 box:[160,148,at(20,0,1,head())+s('M27 91H133L128 142C127.6 145.5 125.5 147 122 147H38C34.5 147 32.4 145.5 32 142Z','#f6dcb8')+s('M27 91L12 106 30 112','#fbeacf')+s('M133 91L148 106 130 112','#fbeacf')+l('M27 91H133')+at(20,-13,1,paw(33)+paw(87))+l('M68 128H92')]
}
export const mascot=(kind='head',size,mood='')=>svg(...poses[kind],'mascot f-'+kind+(mood&&' '+mood),size)

// ---- Animals for people
const base=round
const eyes=(y=70,x=42)=>both(o(x,y,3.2,4)),blush=(y=80,x=31,c=rose)=>both(o(x,y,5.8,3.2,c))
const smile=y=>l(`M54.5 ${y}C55.5 ${y+2.8} 59.3 ${y+2.8} 60 ${y+.3}C60.7 ${y+2.8} 64.5 ${y+2.8} 65.5 ${y}`)
const snout=(y,c=ink)=>f(`M56.6 ${y}C58 ${y-.9} 62 ${y-.9} 63.4 ${y}C63.1 ${y+2.2} 61.6 ${y+3.6} 60 ${y+3.6}C58.4 ${y+3.6} 56.9 ${y+2.2} 56.6 ${y}Z`,c)
// [name, zoom inside the round frame, colour of the paws, drawing]
const friends={
 cat:[tr`小猫`,[-1.8,-3,1.03],'#fff',both(s('M21.5 60C17.5 45 18 28.5 22 23C24.8 20 40 29.5 48.5 38.5'))+both(f('M25.5 33C25 40 25.5 46.5 27 52C30 47.5 34 44 38.5 41.2C34.5 37.5 30 34.7 25.5 33Z',rose))+s(base)+f('M69 36.9C87 39.5 100 51.5 100.9 68C87 66 72 54 69 36.9Z','#c9d1e0')+l('M69 36.9C87 39.5 100 51.5 100.9 68')+blush()+eyes()+snout(75.5)+smile(81.5)+both(w('M13 72L24 74M14.5 83L24.5 81.5'))],
 penguin:[tr`企鹅`,0,'#8ba0cc',w('M57 37C54.5 32 56 27.5 60.5 26M62 37C61.5 33.5 63 31 66.5 30.5')+s(base,'#8ba0cc')+f('M60 57C51 46 27.5 50 27 73C27 89 42 97.5 60 97.5C78 97.5 93 89 93 73C92.5 50 69 46 60 57Z','#fff')+blush(81,36)+eyes(70,43)+s('M52.5 76.5C56 73.5 64 73.5 67.5 76.5C66 81 62.5 83 60 83C57.5 83 54 81 52.5 76.5Z','#ffb45e')],
 bear:[tr`小熊`,0,'#f1d0a6',both(so(31,45,12,12,'#f1d0a6')+o(31,45,5.5,5.5,'#ffe9cd'))+s(base,'#f1d0a6')+o(60,82,15,10.5,'#fff4e4')+blush(81,32,'#f7b79a')+eyes(69)+o(60,77,4.6,3.2)+l('M60 80.5V83.5M55 85.5C56.8 87.8 63.2 87.8 65 85.5')],
 rabbit:[tr`兔子`,[-7,-2,1.11],'#fff',s('M42 45C33 32 29 14 36.5 8.5C45 3.5 54 20 54.5 41')+f('M42.5 36C38 28 35.5 18.5 39 16C43.5 14 47.5 25.5 48.5 35Z','#ffc5cb')+s('M66 41C67.5 20 77.5 4.5 85.5 10C92.5 15.5 87.5 33 78 45')+f('M72 35.5C74 25.5 79 15.5 83 17.5C86.5 20 83 29.5 78 37.5Z','#ffc5cb')+s(base)+blush(80,31,'#ffc5cb')+eyes()+snout(75.5,'#f08a95')+smile(81.5)],
 hamster:[tr`仓鼠`,0,'#f2c594',both(so(35,43,9.5,9.5,'#f2c594')+o(35,43.5,4.5,4.5,'#ffdccb'))+s(base,'#f2c594')+f('M20.5 76C25 63 41 62 50 71C55 75.5 65 75.5 70 71C79 62 95 63 99.5 76C97 91 82 98.7 60 98.7C38 98.7 23 91 20.5 76Z','#fff')+blush(82,32)+eyes(69)+snout(76,'#e8877a')+smile(81.5)+l('M56 37V45M60 37V48M64 37V45')],
 koala:[tr`考拉`,[-.6,-4,1.01],'#d5dcea',both(so(23,51,17.5,17,'#d5dcea')+o(23,52,9,9,'#fbdcd8'))+s(base,'#d5dcea')+blush(82,33)+eyes(69)+o(60,76,5.8,8.5)+l('M55 89C57 91 63 91 65 89')],
 dog:[tr`小狗`,[-5,-9,1.08],'#fff6e8',s(base,'#fff6e8')+f('M60 36C73 36 84 40 91.5 47C90 62 84 74 74 74C64 74 60 60 60 36Z','#e7b98a')+l(base)+both(s('M37 41.5C25 36 11 46 9 62C7.5 76 12 90 20.5 89C28 88 30 74 30.5 61','#d99f69'))+blush(82,34)+eyes()+o(60,77,5.2,3.7)+l('M53.5 83.5C55 87 59.5 87 60 83V80.5M60 83C60.5 87 65 87 66.5 83.5')],
 chick:[tr`小鸡`,0,'#ffe08a',w('M59 36C58 30 55 27 50.5 27M60 36C60 29 62.5 25 67 24M61.5 36C64 32.5 67.5 31.5 71 32.5')+s(base,'#ffe08a')+blush(80,32,'#ffb68a')+eyes(69)+s('M53.5 75C57 72.3 63 72.3 66.5 75C65.5 78.5 62.5 82.5 60 82.5C57.5 82.5 54.5 78.5 53.5 75Z','#ffa24f')],
 frog:[tr`青蛙`,0,'#c4e2ad',s(base,'#c4e2ad')+both(so(38,41,13.5,13.5,'#c4e2ad'))+f('M30 52C38 58 50 53 51 45L69 45C70 53 82 58 90 52L92 62H28Z','#c4e2ad')+both(o(39,41,4,5))+blush(78,30,'#f7bda0')+l('M42 77C50 86.5 70 86.5 78 77')+both(o(56.5,69,1.2))],
 panda:[tr`熊猫`,0,'#3b445c',both(so(31,44,12,12,'#3b445c'))+s(base)+both(o(41,71,8.6,10.5,'#3b445c','rotate(28 41 71)')+o(42.5,70,3,3.7,'#fff'))+both(o(29,86,5.5,3,rose))+o(60,78,4.4,3)+l('M55 83.5C57 86 63 86 65 83.5')],
 sheep:[tr`绵羊`,[-3,-6,1.05],'#ffe3cd',s('M28 88C15 86 12 72 21 66C12 57 19 44 31 46C31 34 46 28 55 35C62 26 78 29 81 40C93 37 103 48 97 59C108 64 107 82 93 86Z')+both(s('M33 70C25 63 14 65 11 71C16 79 27 81 33 78','#ffe3cd'))+s('M60 50C78 50 89 60 89 76C89 92 76 101 60 101C44 101 31 92 31 76C31 60 42 50 60 50Z','#ffe3cd')+s('M35 63C30 56 38 48 45 52C48 44 58 43 61 49C66 43 76 46 77 53C85 51 90 59 85 64C78 66 74 62 72 60C68 65 58 65 55 60C50 66 40 67 35 63Z')+blush(85,42)+eyes(76,48)+snout(81)+smile(87)],
 capybara:[tr`水豚`,0,'#d9b38a',both(so(32,45,7.5,7.5,'#d0a679'))+s('M35 44C44 38.5 76 38.5 85 44C98 52 102 66 101 79C100 94 82 100.5 60 100.5C38 100.5 20 94 19 79C18 66 22 52 35 44Z','#d9b38a')+so(60,31,9,8.5,'#ffb04f')+w('M60 23C61 20 63.5 18.5 66 19')+both(l('M35 66H46'))+o(60,83,20,12.5,'#e9cca6')+both(o(53,79,1.7,2.3))+l('M54 88C56 90.5 64 90.5 66 88')+blush(80,31,'#f0a585')]
}
export const animals=Object.keys(friends)
export const animalName=k=>friends[k][0]

// ---- Robots for AIs
const lugs=both(w('M14.5 63V75')),wire=w('M60 41V31'),shell=s('M43 41H77C92 41 99 50 99 68.5C99 88 92 97 77 97H43C28 97 21 88 21 68.5C21 50 28 41 43 41Z'),grin=l('M55 80C57 82.5 63 82.5 65 80')
const face=blush(80,33)+eyes(69,43)+grin
const robots={
 codex:['#c4ead7',wire+so(60,25,6,6,'#6fc79c')+lugs+shell+l('M37.5 63.5L46 69 37.5 74.5M70 74.5H83')+blush(83,33)+grin],
 claude:['#f8cbb8',wire+l('M60 13.5V30.5M51.5 22H68.5M54 16L66 28M66 16L54 28','zc')+lugs+shell+face],
 gemini:['#ccd9fd',wire+s('M60 10.5C61.5 18.5 64 21 72 22.5C64 24 61.5 26.5 60 34.5C58.5 26.5 56 24 48 22.5C56 21 58.5 18.5 60 10.5Z','#8facfb')+lugs+shell+face],
 local:['#ffd3b8',wire+s('M50 23V34H70V23','#fff')+s('M45.5 24.5L60 11.5L74.5 24.5Z','#ffb48f')+l('M57.5 34V28.5H62.5V34')+lugs+shell+face],
 dot:['#d9d1f7',both(w('M43 34C46.5 28.5 51 25.5 56 24.4'))+so(60,24,7.5,7.5,'#a493ea')+lugs+shell+face],
 other:['#dde4ef',wire+so(60,25,6,6,'#ffd36b')+lugs+shell+face]
}
const kind=k=>Object.hasOwn(robots,k)?k:'other',animal=k=>Object.hasOwn(friends,k)?k:'cat'

// ---- One hidden sheet with every face, so a long chat repeats a short reference.
const sprite=`<svg class="sprite" width="0" height="0" aria-hidden="true">${animals.map(k=>`<symbol id="h-${k}" viewBox="0 0 120 120">${at(...(friends[k][1]||[-8,-11,1.13]),friends[k][3])}</symbol>`).join('')}${Object.keys(robots).map(k=>`<symbol id="r-${k}" viewBox="0 0 120 120">${at(-7,-4,1.12,robots[k][1])}</symbol>`).join('')}</svg>`
export const faces=()=>raw(sprite)
export const friend=k=>raw(`<svg viewBox="0 0 120 120" aria-hidden="true"><use href="#h-${animal(k)}"/></svg>`)
export const robot=k=>raw(`<svg viewBox="0 0 120 120" aria-hidden="true"><use href="#r-${kind(k)}"/></svg>`)

// ---- Who looks like what. Animal, colour and the thing on the desk.
export const tones=[[tr`晴空`,'#cddafd'],[tr`蜜桃`,'#ffd3c0'],[tr`薄荷`,'#cdebdc'],[tr`奶油`,'#ffe6a8'],[tr`丁香`,'#dcd4f7'],[tr`湖水`,'#c9e6f3'],[tr`樱花`,'#fbd0da'],[tr`沙丘`,'#e8d9c3']]
export const things=[tr`杯子`,tr`绿植`,tr`书`,tr`铅笔`,tr`仙人掌`,tr`小黄鸭`]
// In joining order, shifted after twelve. Never guessed from a name.
export const lookAt=i=>[i%12,(i+Math.floor(i/12)*3)%8,i%6]
export const lookCode=v=>v.map(n=>n.toString(36)).join('')
export const readLook=code=>{const v=[...String(code||'')].map(c=>parseInt(c,36));return v.length===3&&v[0]<12&&v[1]<8&&v[2]<6?v:null}

// ---- The office: pale lines on the wall, ink in front, one desk line under all
const p=(d,c='none')=>`<path class="zp" d="${d}" fill="${c}"/>`
const wall=[
 p('M22 24H74C77 24 79 26 79 29V73C79 76 77 78 74 78H22C19 78 17 76 17 73V29C17 26 19 24 22 24ZM48 24V78M17 51H79')+p('M52 45C49 45 48 41 51 40C51 36 57 35 58 39C61 38 63 42 61 45Z')+p('M12 84H84'),
 '<circle class="zp" cx="216" cy="48" r="19" fill="none"/>'+p('M216 48V36M216 48L225 53')+p('M22 60H82M28 60V38H36V60M36 60V42H43V60M46 60L52 40 59 42 54 60M68 60C64 60 64 53 64 52H78C78 53 78 60 74 60ZM71 52C71 46 67 43 65 43M71 52C71 45 75 41 78 42'),
 p('M20 30H46C48 30 49 31 49 33V63C49 65 48 66 46 66H20C18 66 17 65 17 63V33C17 31 18 30 20 30ZM17 57L28 45 36 54 41 49 49 57')+p('M60 40H80V60H60ZM196 28H238C240 28 241 29 241 31V67C241 69 240 70 238 70H196C194 70 193 69 193 67V31C193 29 194 28 196 28ZM200 40H220M200 48H232M200 56H226'),
 p('M10 22C50 42 90 42 120 24M28 29.5L31 44 40 33.5M54 35.7L59 49 66 36.2M82 35.3L90 47 94 32')+p('M200 26H234C236 26 237 27 237 29V63C237 65 236 66 234 66H200C198 66 197 65 197 63V29C197 27 198 26 200 26ZM197 37H237M206 22V29M228 22V29M205 46H209M215 46H219M225 46H229M205 55H209M215 55H219')
],hung=n=>wall[[0,1,2,3,2,3,0,1][n%8]]
const pot=(d,c)=>s(d,c),props=[
 c=>l('M31 149C28.5 146 33.5 143.5 31 140M39 149C36.5 146 41.5 143.5 39 140','za')+s('M24 156H46V170C46 174 43.5 176 40 176H30C26.5 176 24 174 24 170Z',c)+w('M46 160C53 159 53 170 46 169'),
 ()=>s('M35 158C22 156 18 145 21 138C31 139 36 147 35 158Z','#bfe3c6')+s('M35 158C48 157 54 146 52 136C41 137 34 146 35 158Z','#d5eed3')+pot('M24 158H46L43.5 173C43.2 175 42 176 40 176H30C28 176 26.8 175 26.5 173Z','#ffcfb0'),
 ()=>s('M18 168H52V176H18Z','#cfdcfb')+s('M22 160H50V168H22Z','#ffd9c2')+s('M19 152H46V160H19Z')+l('M25 168V176M43 160V168'),
 ()=>s('M29 158L25 138 30 137 34 158','#ffe08a')+s('M38 158L43 134 48 135 43 158','#cfdcfb')+s('M24 156H48L46 173C45.8 175 44.5 176 42.5 176H29.5C27.5 176 26.2 175 26 173Z'),
 ()=>s('M29 160V146C29 137 43 137 43 146V160Z','#c9e6c4')+w('M29 153H25C22 153 21 151 21 147M43 150H47C50 150 51 148 51 144')+pot('M25 160H47L45 174C44.8 175.5 44 176 42.5 176H29.5C28 176 27.2 175.5 27 174Z','#ffcfb0'),
 ()=>s('M20 163C18 172 24 176 33 176H42C52 176 55 168 53 160C49 163 45 162 43 160C47 154 45 145 36 145C28 145 25 151 27 158C25 162 22 161 20 163Z','#ffe08a')+s('M27 152L20 154 27 157','#ffa24f')+o(33.5,152,1.7,2)
]
const desk='<path class="zd" d="M0 176H260"/>',chair='<path class="zp zq" d="M76 176V130C76 119 83 112 94 112H126C137 112 144 119 144 130V176"/>'
const laptop=(t,n)=>s('M84 134H136C139.5 134 142 136.5 142 140V175H78V140C78 136.5 80.5 134 84 134Z')+[`<circle cx="110" cy="155" r="5.5" fill="${t}"/>`,f('M110 161C101 154.5 104 148.5 110 152.5C116 148.5 119 154.5 110 161Z',t),f('M110 148.5L112.2 153 117 153.6 113.5 157 114.4 162 110 159.6 105.6 162 106.5 157 103 153.6 107.8 153Z',t)][n%3]
const legs=c=>w('M37 109L29 117M83 109L91 117M49 128V134M71 128V134')+s('M46 97H74C79 97 81 101 81.5 105L83 120C83.3 125 81 128 76 128H44C39 128 36.7 125 37 120L38.5 105C39 101 41 97 46 97Z',c)
// What an AI on the desk is doing: waiting for its owner, asked for, done with
// something its own owner reads first, or writing. Two that speak at once
// share one balloon with a tail for each.
const says={review:tr`等你看`,asked:tr`找你帮忙`,wrote:tr`写好了`}
const wideOf=t=>[...t].reduce((n,c)=>n+(c>'\u2e80'?6:3.3),7)
const bubble=(xs,t)=>{const two=xs.length>1,h=Math.max(two?36:0,wideOf(t)),m=two?203:Math.max(230-h-2,Math.min(xs[0],254-h));return s(`M${m-h+6} 82H${m+h-6}C${m+h-2} 82 ${m+h} 84 ${m+h} 88V97C${m+h} 101 ${m+h-2} 103 ${m+h-6} 103${xs.toReversed().map(x=>`H${x+5}L${x} 108.5 ${x-5} 103`).join('')}H${m-h+6}C${m-h+2} 103 ${m-h} 101 ${m-h} 97V88C${m-h} 84 ${m-h+2} 82 ${m-h+6} 82Z`)+`<text class="zt" x="${m}" y="97" text-anchor="middle">${t}</text>`}
const typing=x=>`<g class="zo">${[-8,0,8].map(d=>o(x+d,106,2.3,2.3,'#2559e8')).join('')}</g>`
const bots=ais=>{
 const pair=ais.slice(0,2),xs=pair.length>1?[178,228]:[202],both=pair.length>1&&pair.every(a=>says[a.mood])
 return pair.map((a,i)=>{const x=xs[i],r=robots[kind(a.kind)];return `<g class="zb${a.off?' off':''}">${at(x-27.6,114.36,.46,legs(r[0])+r[1])}${says[a.mood]&&!both?bubble([x],says[a.mood]):a.mood==='busy'?typing(x):''}</g>`}).join('')+(both?bubble(xs,pair.every(a=>a.mood==='wrote')?tr`都写好了`:tr`都在等你`):'')
}
const room=b=>svg(260,178,b+desk,'room')
export function seat([a,t,thing],{here=true,ais=[],n=0}={}){
 const k=friends[animals[a]],c=tones[t][1]
 return room(hung(n)+chair+(here?s('M80 176C77 146 87 116 110 116C133 116 143 146 140 176Z',c)+at(62,33,.8,k[3])+laptop(c,a)+so(75,170,6.5,6,k[2])+so(145,170,6.5,6,k[2]):s('M80 170H140C143 170 145 172 145 176H75C75 172 77 170 80 170Z'))+props[thing](c)+bots(ais))
}
export const spare=n=>room(hung(n)+chair+s('M87 146H133C136 146 138 148 138 151V169C138 172 136 174 133 174H87C84 174 82 172 82 169V151C82 148 84 146 87 146Z','none','zh')+l('M110 153V167M103 160H117','zx')+props[1]())
export const den=n=>room(hung(n)+`<g class="mascot f-nap asleep">${at(38,66,.98,poses.nap[2])}</g>`+w('M66 78H74L66 88H74M80 62H86L80 70H86'))
