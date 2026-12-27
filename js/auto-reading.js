
/* SETTINGS */

const MUSIC_VOLUME = 0.15;
let SPEECH_RATE = 0.9;

const SPEECH_PITCH = 1;
const SPEECH_VOLUME = 1;

const FEMALE_VOICE_INDEX = 2;

/* ELEMENTS */

const readText = document.getElementById("readText");
const playButton = document.getElementById("playButton");
const music = document.getElementById("bgMusic");

const progressFill = document.getElementById("progressFill");
const progressLabel = document.getElementById("progressLabel");

const maleButton = document.getElementById("maleVoice");
const femaleButton = document.getElementById("femaleVoice");

const speedButton = document.getElementById("speedButton");
const audioProgressFill = document.getElementById("audioProgressFill");
const timeDisplay = document.getElementById("timeDisplay");

const downloadButton = document.getElementById("downloadButton");
const downloadTextButton = document.getElementById("downloadTextButton");

/* TEXT SETTINGS */

let originalText = "";
let sentences = [];

let currentIndex = 0;
let isPlaying = false;
let startedAt = 0;
let elapsedBefore = 0;
let timer = null;
let session = 0;

/* VOICE SETTINGS */

let selectedGender = "male";
let selectedVoice = null;
let voices = [];

function loadVoices(){

  voices = speechSynthesis.getVoices();

  const bengaliVoices = voices.filter(v =>
    v.lang.toLowerCase().startsWith("bn")
  );

  if(!bengaliVoices.length){
    selectedVoice = null;
    return;
  }

  if(selectedGender === "female"){
    selectedVoice = bengaliVoices[FEMALE_VOICE_INDEX] || null;
  }else{
    selectedVoice = bengaliVoices[0];
  }

}

loadVoices();
speechSynthesis.onvoiceschanged = loadVoices;

/* =================================
   HTML + URL TEXT LOADER
================================= */

async function loadReadingText(){

  const paragraphs = [...readText.querySelectorAll("p")];

  const results = await Promise.all(
    paragraphs.map(async p => {

      const fallbackText = p.innerText.trim();

      const url =
        p.dataset.url ||
        p.dataset.src ||
        p.getAttribute("href") ||
        p.getAttribute("src");

      // URL না থাকলে HTML লেখা
      if(!url){
        return fallbackText;
      }

      // URL থাকলে আগে URL লোড
      try{

        const response = await fetch(url, {
          cache: "no-store"
        });

        if(!response.ok){
          throw new Error("URL loading failed");
        }

        const content = await response.text();

        let text = content;

        // HTML ফাইল হলে শুধু body-এর লেখা নেওয়া
        if(/<html|<body|<p[\s>]/i.test(content)){

          const parser = new DOMParser();
          const doc = parser.parseFromString(
            content,
            "text/html"
          );

          doc.querySelectorAll(
            "script,style,noscript,iframe"
          ).forEach(el => el.remove());

          text = doc.body.innerText;

        }

        text = text.trim();

        if(!text){
          throw new Error("Empty content");
        }

        return text;

      }catch(error){

        // ইন্টারনেট না থাকলে HTML-এর লেখা
        console.warn("URL unavailable, using HTML text:", error);

        return fallbackText;

      }

    })
  );

  originalText = results
    .filter(text => text)
    .join("\n\n");

  // কোনো p না থাকলেও সরাসরি HTML লেখা সাপোর্ট
  if(!paragraphs.length){
    originalText = readText.innerText.trim();
  }

  createSentences();

}

/* =================================
   SENTENCE PREPARATION
================================= */

function createSentences(){

  sentences = originalText
    .split(/(?<=[।?!])\s*/)
    .map(s => s.trim())
    .filter(Boolean);

  readText.innerHTML = "";

  sentences.forEach((sentence,index)=>{

    const span = document.createElement("span");

    span.className = "sentence";
    span.textContent = sentence + " ";
    span.dataset.index = index;

    readText.appendChild(span);

  });

  currentIndex = 0;
  updateProgress();

}

/* DISPLAY */

function updateProgress(){

  const total = sentences.length;
  const done = currentIndex;

  const percentage = total
    ? (done / total) * 100
    : 0;

  progressFill.style.width = percentage + "%";

  const banglaNumber = n =>
    String(n).replace(/\d/g,d=>"০১২৩৪৫৬৭৮৯"[d]);

  progressLabel.textContent =
    `পড়া হচ্ছে ${banglaNumber(done)}/${banglaNumber(total)}`;

  audioProgressFill.style.width = percentage + "%";

}

function highlightSentence(index){

  document.querySelectorAll(".sentence").forEach(el=>{
    el.classList.remove("active");
  });

  const active = readText.querySelector(
    `.sentence[data-index="${index}"]`
  );

  if(active){

    active.classList.add("active");

    active.scrollIntoView({
      behavior:"smooth",
      block:"center"
    });

  }

}

/* VOICE SELECTION */

function selectGender(gender){

  selectedGender = gender;

  maleButton.classList.toggle("active",gender==="male");
  femaleButton.classList.toggle("active",gender==="female");

  loadVoices();

  if(isPlaying){
    playCurrentSentence();
  }

}

maleButton.addEventListener("click",()=>{
  selectGender("male");
});

femaleButton.addEventListener("click",()=>{
  selectGender("female");
});

/* SPEECH */

function playCurrentSentence(){

  if(currentIndex >= sentences.length){
    finishReading();
    return;
  }

  speechSynthesis.cancel();

  const mySession = session;

  const utterance = new SpeechSynthesisUtterance(
    sentences[currentIndex]
  );

  utterance.lang = "bn-BD";
  utterance.rate = SPEECH_RATE;
  utterance.pitch = SPEECH_PITCH;
  utterance.volume = SPEECH_VOLUME;

  if(selectedVoice){
    utterance.voice = selectedVoice;
  }

  highlightSentence(currentIndex);
  updateProgress();

  utterance.onend = ()=>{

    if(mySession !== session || !isPlaying) return;

    currentIndex++;

    updateProgress();

    if(currentIndex < sentences.length){
      playCurrentSentence();
    }else{
      finishReading();
    }

  };

  utterance.onerror = event=>{

    if(mySession !== session) return;

    if(event.error !== "canceled" &&
       event.error !== "interrupted"){
      pauseReading();
    }

  };

  speechSynthesis.speak(utterance);

}

/* PLAY */

async function startReading(){

  if(isPlaying) return;

  if(!originalText){
    await loadReadingText();
  }

  if(!sentences.length) return;

  if(currentIndex >= sentences.length){
    currentIndex = 0;
    elapsedBefore = 0;
    timeDisplay.textContent = "00:00";
  }

  loadVoices();

  session++;
  isPlaying = true;

  startedAt = Date.now();

  playButton.innerHTML =
    '<i class="fa-solid fa-pause"></i>';

  music.volume = MUSIC_VOLUME;
  music.play().catch(()=>{});

  playCurrentSentence();

  clearInterval(timer);
  timer = setInterval(updateTime,1000);

}

/* PAUSE */

function pauseReading(){

  if(!isPlaying) return;

  isPlaying = false;

  speechSynthesis.cancel();

  session++;

  elapsedBefore += (Date.now()-startedAt)/1000;

  clearInterval(timer);

  playButton.innerHTML =
    '<i class="fa-solid fa-play"></i>';

  music.pause();

}

/* TOGGLE */

playButton.addEventListener("click",()=>{

  if(isPlaying){
    pauseReading();
  }else{
    startReading();
  }

});

/* FINISH */

function finishReading(){

  isPlaying = false;

  speechSynthesis.cancel();

  session++;

  currentIndex = sentences.length;

  clearInterval(timer);

  playButton.innerHTML =
    '<i class="fa-solid fa-rotate-right"></i>';

  music.pause();

  progressFill.style.width = "100%";
  audioProgressFill.style.width = "100%";

  progressLabel.textContent = "পড়া শেষ";

}

/* TIME */

function updateTime(){

  const elapsed =
    elapsedBefore + (Date.now()-startedAt)/1000;

  const minutes = Math.floor(elapsed/60);
  const seconds = Math.floor(elapsed%60);

  timeDisplay.textContent =
    String(minutes).padStart(2,"0")+":"+
    String(seconds).padStart(2,"0");

}

/* SPEED */

speedButton.addEventListener("click",()=>{

  const speeds = [0.7,0.8,0.9,1,1.1,1.2,1.3];

  let index = speeds.indexOf(SPEECH_RATE);

  SPEECH_RATE = speeds[(index+1)%speeds.length];

  speedButton.textContent = SPEECH_RATE+"x";

  if(isPlaying){
    playCurrentSentence();
  }

});

/* DOWNLOAD TEXT */

function downloadText(){

  if(!originalText){
    loadReadingText().then(downloadLoadedText);
    return;
  }

  downloadLoadedText();

}

function downloadLoadedText(){

  const blob = new Blob(
    [originalText],
    {type:"text/plain;charset=utf-8"}
  );

  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");

  a.href = url;
  a.download = "bangla-reading.txt";

  a.click();

  setTimeout(()=>URL.revokeObjectURL(url),1000);

}

downloadButton.addEventListener("click",downloadText);
downloadTextButton.addEventListener("click",downloadText);

/* INITIAL */

music.volume = MUSIC_VOLUME;

loadReadingText();
