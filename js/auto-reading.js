/* SETTINGS */

const MUSIC_VOLUME = 0.15;
let SPEECH_RATE = 1;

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
const totalTimeDisplay = document.getElementById("totalTimeDisplay");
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
let loadingPromise = null;

let estimatedDuration = 0;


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


/* MUSIC CONTROL */

function stopBackgroundMusic(){

  music.pause();

  try{
    music.currentTime = 0;
  }catch(error){}

}


/* HTML CONTENT EXTRACTION */

function extractText(html){

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");

  doc.querySelectorAll(
    "script,style,noscript,iframe"
  ).forEach(el => el.remove());

  return doc.body.innerText.trim();

}


/* JSON CONTENT READER */

function extractJSONContent(data){

  let html = "";

  if(data.title){

    const titleElement = document.querySelector(".heading h1");

    if(titleElement){
      titleElement.innerHTML = escapeHTML(data.title);
    }

  }

  if(Array.isArray(data.chapters)){

    data.chapters.forEach(chapter => {

      if(chapter.heading){
        html += `<h2>${escapeHTML(String(chapter.heading))}</h2>`;
      }

      if(chapter.content !== undefined && chapter.content !== null){

        if(typeof chapter.content === "string"){
          html += chapter.content;
        }else{
          html += `<p>${escapeHTML(String(chapter.content))}</p>`;
        }

      }else if(chapter.text){

        html += `<p>${escapeHTML(String(chapter.text))}</p>`;

      }

    });

    return html;

  }

  if(typeof data.content === "string"){
    return data.content;
  }

  if(typeof data.text === "string"){
    return `<p>${escapeHTML(data.text).replace(/\r?\n/g,"<br>")}</p>`;
  }

  throw new Error("JSON-এর content, text অথবা chapters পাওয়া যায়নি");

}


/* ESCAPE HTML */

function escapeHTML(text){

  const div = document.createElement("div");
  div.textContent = text;

  return div.innerHTML;

}


/* HTML + TXT + JSON LOADER */

async function loadReadingText(){

  if(loadingPromise){
    return loadingPromise;
  }

  loadingPromise = (async()=>{

    const originalHTML = readText.innerHTML;

    try{

      const paragraphs = [
        ...readText.querySelectorAll("p")
      ];

      const urls = paragraphs.map(p => ({
        element:p,
        url:
          p.dataset.url ||
          p.dataset.src ||
          p.getAttribute("href") ||
          p.getAttribute("src")
      }));

      const linkedElements = urls.filter(item => item.url);

      if(!linkedElements.length){
        createSentences();
        return;
      }

      const results = await Promise.all(

        linkedElements.map(async item => {

          const response = await fetch(item.url,{
            cache:"no-store"
          });

          if(!response.ok){
            throw new Error("ফাইল লোড হয়নি: HTTP " + response.status);
          }

          const content = (await response.text())
            .replace(/^\uFEFF/,"")
            .trim();

          if(!content){
            throw new Error("ফাইল খালি");
          }

          const extension = item.url
            .split("?")[0]
            .split("#")[0]
            .split(".")
            .pop()
            .toLowerCase();

          if(
            extension === "json" ||
            content.startsWith("{") ||
            content.startsWith("[")
          ){

            const data = JSON.parse(content);

            return {
              element:item.element,
              html:extractJSONContent(data)
            };

          }

          if(
            extension === "html" ||
            extension === "htm" ||
            /<html|<body/i.test(content)
          ){

            const parser = new DOMParser();

            const doc = parser.parseFromString(
              content,
              "text/html"
            );

            doc.querySelectorAll(
              "script,style,noscript,iframe"
            ).forEach(el => el.remove());

            return {
              element:item.element,
              html:doc.body.innerHTML
            };

          }

          return {
            element:item.element,
            html:content
              .split(/\r?\n/)
              .map(line =>
                line.trim()
                  ? `<p>${escapeHTML(line)}</p>`
                  : ""
              )
              .join("")
          };

        })

      );

      results.forEach(result => {
        result.element.innerHTML = result.html;
      });

      createSentences();

    }catch(error){

      console.error("Reading Loader Error:",error);

      if(!readText.innerText.trim()){
        readText.innerHTML = originalHTML;
      }

      createSentences();

    }

  })();

  try{
    await loadingPromise;
  }finally{
    loadingPromise = null;
  }

}


/* SENTENCE PREPARATION */

function createSentences(){

  sentences = [];
  currentIndex = 0;

  readText.querySelectorAll(".sentence").forEach(span=>{
    span.replaceWith(...span.childNodes);
  });

  const walker = document.createTreeWalker(
    readText,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode(node){

        if(!node.textContent.trim()){
          return NodeFilter.FILTER_REJECT;
        }

        if(
          node.parentElement &&
          node.parentElement.closest(
            "script,style,noscript,iframe"
          )
        ){
          return NodeFilter.FILTER_REJECT;
        }

        return NodeFilter.FILTER_ACCEPT;

      }
    }
  );

  const tasks = [];
  let node;

  while(node = walker.nextNode()){

    const text = node.textContent;
    const regex = /[^।?!]+[।?!]+|[^।?!]+$/g;

    let match;

    while(match = regex.exec(text)){

      if(!match[0].trim()) continue;

      tasks.push({
        node:node,
        start:match.index,
        end:match.index + match[0].length,
        text:match[0].trim()
      });

    }

  }

  tasks.forEach((task,index)=>{

    task.index = index;
    sentences.push(task.text);

  });

  for(let i = tasks.length - 1; i >= 0; i--){

    const task = tasks[i];

    try{

      const range = document.createRange();

      range.setStart(task.node,task.start);
      range.setEnd(task.node,task.end);

      const fragment = range.extractContents();

      const span = document.createElement("span");

      span.className = "sentence";
      span.dataset.index = task.index;

      span.appendChild(fragment);

      range.insertNode(span);

    }catch(error){

      console.warn("Sentence wrapper error:",error);

    }

  }

  originalText = sentences.join("\n");

  calculateEstimatedDuration();
  updateProgress();

  elapsedBefore = 0;
  startedAt = 0;

  audioProgressFill.style.width = "0%";
  timeDisplay.textContent = "00:00";

  updateTotalTime();

}


/* WORD COUNT */

function countWords(text){

  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .length;

}


/* TOTAL WORD COUNT */

function getTotalWords(){

  return sentences.reduce(
    (total,sentence)=>total + countWords(sentence),
    0
  );

}


/* COMPLETED WORD COUNT */

function getCompletedWords(){

  return sentences
    .slice(0,currentIndex)
    .reduce(
      (total,sentence)=>total + countWords(sentence),
      0
    );

}


/* TIME FORMAT */

function formatTime(seconds){

  seconds = Math.max(0,Math.ceil(seconds || 0));

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;

  return (
    String(minutes).padStart(2,"0") + ":" +
    String(remainingSeconds).padStart(2,"0")
  );

}


/* ELAPSED TIME */

function getElapsedTime(){

  return elapsedBefore +
    (isPlaying ? (Date.now()-startedAt)/1000 : 0);

}


/* INITIAL ESTIMATED DURATION */

function calculateEstimatedDuration(){

  const totalWords = getTotalWords();

  const wordsPerSecond = 2.2 * SPEECH_RATE;

  estimatedDuration = Math.max(
    1,
    totalWords / wordsPerSecond
  );

  updateTotalTime();

}


/* ADAPTIVE TOTAL TIME */

/*
  প্রথমে আনুমানিক সময় দেখাবে।
  বাক্য শেষ হওয়ার পর প্রকৃত পড়ার গতি হিসাব করবে।
  এরপর মোট শব্দ ও প্রকৃত গতির ভিত্তিতে
  মোট সময় সংশোধন করবে।
*/

function updateAdaptiveDuration(){

  const totalWords = getTotalWords();
  const completedWords = getCompletedWords();
  const elapsed = getElapsedTime();

  if(
    totalWords <= 0 ||
    completedWords <= 0 ||
    elapsed <= 0
  ){
    return;
  }

  const actualWordsPerSecond =
    completedWords / elapsed;

  if(actualWordsPerSecond <= 0) return;

  estimatedDuration =
    totalWords / actualWordsPerSecond;

  estimatedDuration = Math.max(
    elapsed,
    estimatedDuration
  );

  updateTotalTime();

}


/* TOTAL TIME DISPLAY */

function updateTotalTime(){

  totalTimeDisplay.textContent =
    formatTime(estimatedDuration);

}


/* DISPLAY PROGRESS */

function updateProgress(){

  const total = sentences.length;
  const done = currentIndex;

  const percentage = total
    ? (done / total) * 100
    : 0;

  progressFill.style.width = percentage + "%";

  const banglaNumber = n =>
    String(n).replace(
      /\d/g,
      d => "০১২৩৪৫৬৭৮৯"[d]
    );

  progressLabel.textContent =
    `পড়া হচ্ছেঃ- ${banglaNumber(done)} / ${banglaNumber(total)}`;

}


/* TIME PROGRESS */

function updateTime(){

  const elapsed = getElapsedTime();

  timeDisplay.textContent = formatTime(elapsed);

  const percentage = estimatedDuration
    ? Math.min(
        100,
        (elapsed / estimatedDuration) * 100
      )
    : 0;

  audioProgressFill.style.width =
    percentage + "%";

}


/* AUTO SCROLL + HIGHLIGHT */

function highlightSentence(index){

  readText.querySelectorAll(".sentence.active").forEach(el=>{
    el.classList.remove("active");
  });

  const active = readText.querySelector(
    `.sentence[data-index="${index}"]`
  );

  if(!active) return;

  active.classList.add("active");

  const container = readText;

  requestAnimationFrame(()=>{

    const containerRect = container.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();

    const currentScroll = container.scrollTop;

    const activeTop =
      activeRect.top -
      containerRect.top +
      currentScroll;

    const activeHeight = activeRect.height;

    const targetScroll =
      activeTop -
      (container.clientHeight / 2) +
      (activeHeight / 2);

    const maxScroll =
      container.scrollHeight -
      container.clientHeight;

    const finalScroll = Math.max(
      0,
      Math.min(targetScroll,maxScroll)
    );

    container.scrollTo({
      top:finalScroll,
      behavior:"smooth"
    });

  });

}


/* VOICE SELECTION */

function selectGender(gender){

  selectedGender = gender;

  maleButton.classList.toggle(
    "active",
    gender === "male"
  );

  femaleButton.classList.toggle(
    "active",
    gender === "female"
  );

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

    /* প্রতিটি বাক্য শেষে প্রকৃত গতি দিয়ে মোট সময় আপডেট */

    updateAdaptiveDuration();

    if(currentIndex < sentences.length){
      playCurrentSentence();
    }else{
      finishReading();
    }

  };

  utterance.onerror = event=>{

    if(mySession !== session) return;

    if(
      event.error !== "canceled" &&
      event.error !== "interrupted"
    ){
      pauseReading();
    }

  };

  speechSynthesis.speak(utterance);

}


/* PLAY */

async function startReading(){

  if(isPlaying) return;

  if(!sentences.length){
    await loadReadingText();
  }

  if(!sentences.length) return;

  if(currentIndex >= sentences.length){

    currentIndex = 0;
    elapsedBefore = 0;

    timeDisplay.textContent = "00:00";
    audioProgressFill.style.width = "0%";

    calculateEstimatedDuration();

    readText.scrollTop = 0;

  }

  loadVoices();

  session++;

  const currentSession = session;

  isPlaying = true;

  startedAt = Date.now();

  playButton.innerHTML =
    '<i class="fa-solid fa-pause"></i>';

  music.volume = MUSIC_VOLUME;

  const musicPromise = music.play();

  if(musicPromise && typeof musicPromise.then === "function"){

    musicPromise.then(()=>{

      if(!isPlaying || session !== currentSession){
        stopBackgroundMusic();
      }

    }).catch(error=>{
      console.warn("Background music play error:",error);
    });

  }

  playCurrentSentence();

  clearInterval(timer);

  timer = setInterval(updateTime,1000);

  updateTime();

}


/* PAUSE */

function pauseReading(){

  if(!isPlaying) return;

  elapsedBefore +=
    (Date.now()-startedAt)/1000;

  isPlaying = false;

  session++;

  speechSynthesis.cancel();

  clearInterval(timer);

  updateTime();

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

  if(!isPlaying) return;

  elapsedBefore +=
    (Date.now()-startedAt)/1000;

  isPlaying = false;

  session++;

  speechSynthesis.cancel();

  clearInterval(timer);

  currentIndex = sentences.length;

  /* শেষ হলে মোট সময় ও বর্তমান সময় সমান */

  estimatedDuration = elapsedBefore;

  updateTotalTime();
  updateTime();

  playButton.innerHTML =
    '<i class="fa-solid fa-rotate-right"></i>';

  stopBackgroundMusic();

  progressFill.style.width = "100%";
  audioProgressFill.style.width = "100%";

  progressLabel.textContent = "পড়া শেষঃ- 💛";

}


/* SPEED */

speedButton.addEventListener("click",()=>{

  const speeds = [
    0.5,0.7,1,1.5,1.7
  ];

  let index = speeds.indexOf(SPEECH_RATE);

  SPEECH_RATE = speeds[
    (index+1)%speeds.length
  ];

  speedButton.textContent =
    SPEECH_RATE+"x";

  /*
    পড়া শুরু না হলে নতুন গতির ভিত্তিতে
    প্রাথমিক মোট সময় হিসাব হবে।
    চলমান অবস্থায় প্রকৃত গতির হিসাব
    পরবর্তী বাক্য শেষ হলে আপডেট হবে।
  */

  if(!isPlaying && currentIndex === 0){
    calculateEstimatedDuration();
  }

  if(isPlaying){
    playCurrentSentence();
  }

  updateTime();

});


/* DOWNLOAD TEXT */

function downloadText(){

  if(!sentences.length){

    loadReadingText().then(()=>{

      if(sentences.length){
        downloadLoadedText();
      }

    });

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

  setTimeout(()=>{
    URL.revokeObjectURL(url);
  },1000);

}


downloadButton.addEventListener(
  "click",
  downloadText
);

downloadTextButton.addEventListener(
  "click",
  downloadText
);


/* INITIAL */

music.volume = MUSIC_VOLUME;

loadReadingText();
