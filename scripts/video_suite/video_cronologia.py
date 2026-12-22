"""Cria um vídeo narrado a partir dos marcos do relatório mestre."""
import asyncio,json,math,subprocess,sys,textwrap
from pathlib import Path
import edge_tts
from PIL import Image,ImageDraw,ImageFont
root=Path(__file__).resolve().parents[2]
out=root/'output/videos/robostorm_cronologia'
out.mkdir(parents=True,exist_ok=True)
sys.path.insert(0,str(root/'scripts/video_suite'))
from pronuncia_curso_v2 import fonetico_v2
from pronuncia_curso_robostorm import fonetico_curso
chapters=[
('05–06 DEZ','O início','Portal, simulador e hardware configurável','O registro começa com o portal RoboStorm, o simulador de Arduino e a visualização do robô. Em seguida, chegam sensores configuráveis, bateria e um segundo robô.','output/rl/validacao_1221/galeria_atual.png','docs/RELATORIO-MESTRE.md §3'),
('07–16 DEZ','Do simulador ao treinamento','Laboratório de IA, pistas e otimização','O laboratório de inteligência artificial evolui junto com as pistas e a otimização. Entre as correções, entram a preservação do melhor candidato e a recuperação da linha depois de obstáculos.','output/rl/validacao_recuperacao/preview0.png','docs/RELATORIO-MESTRE.md §3'),
('16 DEZ','Aprender a desviar','Memória de desvio e ultrassons','Nos primeiros experimentos de aprendizagem por reforço com obstáculos, o registro mostra uma passagem de dezesseis vírgula seis para noventa e dois vírgula nove por cento dos obstáculos superados, na régua usada naquele experimento.','output/rl/validacao_recuperacao/preview1.png','docs/metricas/mudancas.csv · R01'),
('18–19 DEZ','Medir no sentido correto','Contramão e distância até paredes','Os testes de slalom e labirinto revelaram que passar por um bloco não bastava. A avaliação passou a considerar o sentido da pista, e a simulação dos ultrassons foi ajustada para enxergar as paredes.','output/rl/validacao_1221/par3.png','docs/RELATORIO-MESTRE.md §6'),
('19 DEZ','O teste na plataforma','O treino precisava funcionar no navegador','O teste dos modelos diretamente na plataforma expôs diferenças entre o treino e o simulador. A equipe corrigiu a aplicação dos sensores e pistas, os botões para carregar o código e a montagem dos ultrassons.','output/rl/validacao_1221/galeria_atual.png','docs/RELATORIO-MESTRE.md · 19/12, 17:05–18:35'),
('19–20 DEZ','Pistas mistas e calibração','Linha, obstáculos e mudança de piso','O mapa misto passou a reunir trechos diferentes. Surgiram redes especialistas e um seletor capaz de calibrar os sensores na largada. Também foi corrigida a configuração do segundo robô.','output/rl/validacao_1221/par7.png','docs/RELATORIO-MESTRE.md · 19–20/12'),
('21 DEZ · MADRUGADA','Uma regressão importante','A mesma régua para comparar','Uma mudança de velocidade no treinamento trouxe uma surpresa: o novo modelo não superou o antigo em todas as provas. Foi preciso comparar ambos sob a mesma física e também observar o comportamento no navegador.','output/rl/validacao_1221/par2.png','docs/RELATORIO-MESTRE.md · 21/12, 00:52–00:59'),
('21 DEZ · MANHÃ','A rota revelou o erro','O robô voltou pelo caminho oposto','Ao observar a trajetória, vimos um problema que a distância percorrida escondia: o robô contornava obstáculos próximos e reencontrava a linha no sentido contrário. Essa descoberta levou a uma nova prova por marcos ordenados.','output/rl/validacao_1221/inversao.png','docs/RELATORIO-MESTRE.md · 21/12, 08:01'),
('21 DEZ · MANHÃ','Rede e montagem juntas','Destilação para Arduino e teste da posição','Uma rede menor foi treinada para imitar a rede do ESP trinta e dois. Os testes também mostraram que a posição dos ultrassons fazia grande diferença. Por isso, rede e montagem foram avaliadas separadamente e em conjunto.','output/rl/validacao_recuperacao/preview1.png','docs/RELATORIO-MESTRE.md · 21/12, 08:01'),
('21 DEZ · TARDE','Recuperar a linha','Proteção para desvios consecutivos','A proteção adicionada aos dois seguidores de linha usa a sequência das leituras dos sensores para corrigir o giro em uma situação específica. Os pesos da rede neural permaneceram iguais.','output/rl/rota_blocos_90/Arduino.png','docs/RELATORIO-MESTRE.md · 21/12, 13:06'),
('21 DEZ · TARDE','O que mudou nos testes','2.240 comparações pareadas no Chrome','Na bateria de simulação, o ESP trinta e dois passou de oitocentos e vinte e sete para oitocentos e sessenta retornos. O Arduino passou de oitocentos e quinze para oitocentos e quarenta e nove. O critério usa marcos e permite desvios.','output/rl/validacao_recuperacao/preview2.png','docs/metricas/mudancas.csv · N67–N68'),
('SITUAÇÃO ATUAL','Ainda há trabalho pela frente','Validação física continua pendente','Nos cenários difíceis com obstáculos próximos, ainda houve falhas. Os resultados apresentados são da simulação. A próxima etapa é conferir a montagem, os sensores e o comportamento em robôs físicos.','output/rl/validacao_1221/par0.png','docs/RELATORIO-MESTRE.md · 21/12, 13:06'),
]
def ft(n,b=False):return ImageFont.truetype('C:/Windows/Fonts/segoeui'+('b' if b else '')+'.ttf',n)
def screen(i):
    date,title,subtitle,voice,img,source=chapters[i]
    im=Image.new('RGB',(1920,1080),'#091727');g=ImageDraw.Draw(im)
    g.rectangle((0,0,1920,11),fill='#39e4ba')
    g.text((90,52),'ROBOSTORM',font=ft(38,True),fill='#eaf8ff')
    g.text((395,63),'CRONOLOGIA DAS MUDANÇAS',font=ft(23,True),fill='#8faec4')
    g.text((1830,58),f'{i+1:02} / {len(chapters):02}',font=ft(25,True),fill='#75e5c4',anchor='ra')
    g.text((90,175),date,font=ft(28,True),fill='#4ae3bb')
    g.text((90,228),title,font=ft(57,True),fill='#f2f8ff')
    g.text((90,312),subtitle,font=ft(30),fill='#c1d7e7')
    g.rounded_rectangle((90,396,775,842),radius=22,fill='#142a40')
    import re
    words=textwrap.wrap(voice,35)
    for j,line in enumerate(words):
        g.text((125,435+j*51),line,font=ft(30),fill='#edf6ff')
    g.text((125,795),'Fonte  '+source,font=ft(19),fill='#8aabc0')
    g.rounded_rectangle((805,396,1830,842),radius=22,fill='#142a40')
    pic=Image.open(root/img).convert('RGB')
    pic.thumbnail((980,410),Image.Resampling.LANCZOS)
    im.paste(pic,(int(1317-pic.width/2),int(619-pic.height/2)))
    g.text((1825,861),'Imagem de demonstração do projeto',font=ft(19),fill='#8aabc0',anchor='ra')
    g.line((90,930,1830,930),fill='#29465e',width=3)
    for k in range(len(chapters)):
        x=90+k*1740/(len(chapters)-1)
        col='#4ae3bb' if k<=i else '#38526a'
        g.ellipse((x-7,923,x+7,937),fill=col)
    g.text((90,971),'Registros do projeto  •  dezembro de 2026',font=ft(23),fill='#9ab7cb')
    g.text((1830,971),'Demonstrações no simulador',font=ft(23),fill='#9ab7cb',anchor='ra')
    im.save(out/f'quadro_{i:02}.png')
async def speak(i):
    f=out/f'voz_{i:02}.mp3'
    if f.exists() and f.stat().st_size>1000:return
    s=fonetico_v2(fonetico_curso(chapters[i][3]))
    await edge_tts.Communicate(s,'pt-BR-FranciscaNeural',rate='+7%').save(str(f))
async def main():
    for i in range(len(chapters)):
        screen(i)
        await speak(i)
        print('Narração',i+1,flush=True)
asyncio.run(main())
def stamp(s):
    n=round(s*1000);h,n=divmod(n,3600000);m,n=divmod(n,60000);q,n=divmod(n,1000)
    return f'{h:02}:{m:02}:{q:02},{n:03}'
segments=[];subs=[];total=0
for i,c in enumerate(chapters):
    v=out/f'voz_{i:02}.mp3'
    dur=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',str(v)]))
    length=math.ceil((dur+1.3)*30)/30
    dest=out/f'segmento_{i:02}.mp4'
    subprocess.run(['ffmpeg','-v','error','-y','-loop','1','-framerate','30','-i',str(out/f'quadro_{i:02}.png'),'-i',str(v),'-filter_complex',f'[1:a]adelay=500|500,apad=whole_dur={length},atrim=0:{length},aresample=48000[a]','-map','0:v','-map','[a]','-t',str(length),'-c:v','libx264','-preset','veryfast','-threads','3','-crf','19','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-ac','2','-r','30',str(dest)],check=True)
    segments.append(dest);subs.append(f'{i+1}\n{stamp(total+.5)} --> {stamp(total+.5+dur)}\n'+ '\n'.join(textwrap.wrap(c[3],64)))
    total+=length
    print('Cena',i+1,round(length,1),flush=True)
(out/'unir.txt').write_text(''.join("file '"+x.name+"'\n" for x in segments),encoding='utf8')
subprocess.run(['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i',str(out/'unir.txt'),'-c','copy','-movflags','+faststart',str(out/'RoboStorm_Cronologia.mp4')],check=True)
(out/'RoboStorm_Cronologia.srt').write_text('\n\n'.join(subs)+'\n',encoding='utf-8-sig')
(out/'roteiro.json').write_text(json.dumps(chapters,ensure_ascii=False,indent=2),encoding='utf8')
print('Concluído',round(total,1),flush=True)
