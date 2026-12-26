# WHISPER_MODEL=path bash check.sh film.mp4: format, decode, black or frozen parts, speech, sound score, contact sheets.
F=$1; mkdir -p tmp
(ffprobe -v error -count_packets -show_entries stream=codec_name,width,height,r_frame_rate,nb_read_packets:format=duration -of csv=p=0 $F; ffmpeg -v error -i $F -f null - && echo decode ok; ffmpeg -hide_banner -i $F -vf blackdetect=d=0.05:pix_th=0.02,freezedetect=n=0.0003:d=3 -an -f null - 2>&1 | grep -oE "black_start.*|freeze_(start|duration): [0-9.]+" | paste -sd' ' -) > tmp/c1.txt &
(ffmpeg -v error -y -i $F -ar 16000 -ac 1 tmp/final.wav; whisper-cli -m "$WHISPER_MODEL" -l en -np -nt -f tmp/final.wav 2>/dev/null) > tmp/c2.txt &
ffmpeg -v error -y -i $F -vf "fps=1/2.6,scale=480:-1,tile=8x7:padding=4" -frames:v 1 tmp/final.png &
(timeout 100 earshot critique $F 2>/dev/null | sed -n 1,6p | cut -c1-200) > tmp/c3.txt &
wait; cat tmp/c1.txt tmp/c3.txt tmp/c2.txt
