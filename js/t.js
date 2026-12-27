
/* =====================================
   SETTINGS
===================================== */

const MUSIC_VOLUME = 0.15;

let SPEECH_RATE = 0.9;

const SPEECH_PITCH = 1;
const SPEECH_VOLUME = 1;

const FEMALE_VOICE_INDEX = 2;

/* =====================================
   ELEMENTS
===================================== */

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

/* =====================================
   TEXT SETTINGS
===================================== */

let originalText = "";
let sentences = [];
let sentenceElements = [];

let currentIndex = 0;
let isPlaying = false;

let startedAt = 0;
let elapsedBefore = 0;

let timer = null;
let session = 0;

let originalHTML = "";
let contentLoaded = false;

/* =====================================
   VOICE SETTINGS
===================================== */

let selectedGender = "male";
let selectedVoice = null;
let voices = [];

function loadVoices(){

  if(!("speechSynthesis" in window)) return;

  voices = speechSynthesis.getVoices();

  const bengaliVoices = voices.filter(v =>
    v.lang.toLowerCase().startsWith("bn")
  );

  if(!bengaliVoices.length){
    selectedVoice = null;
    return;
  }

  if(selectedGender === "female"){
    selectedVoice =
      bengaliVoices[FEMALE_VOICE_INDEX] || null;
  }else{
    selectedVoice = bengaliVoices[0];
  }

}

if("speechSynthesis" in window){

  loadVoices();

  speechSynthesis.onvoiceschanged = loadVoices;

}

/* =====================================
   HTML SECURITY
===================================== */

// JSON/HTML থেকে অপ্রয়োজনীয় ও বিপজ্জনক
// element সরানো হবে।

function sanitizeHTML(html){

  const parser = new DOMParser();

  const doc = parser.parseFromString(
    String(html),
    "text/html"
  );

  doc.querySelectorAll(
    "script,style,noscript,iframe,object,embed,form,base,meta,link"
  ).forEach(el => el.remove());

  doc.querySelectorAll("*").forEach(el => {

    [...el.attributes].forEach(attr => {

      const name = attr.name.toLowerCase();
      const value = attr.value.trim().toLowerCase();

      if(name.startsWith("on")){
        el.removeAttribute(attr.name);
      }

      if(
        ["javascript:", "vbscript:", "data:text/html"].some(
          prefix => value.startsWith(prefix)
        )
      ){
        el.removeAttribute(attr.name);
      }

    });

  });

  return doc.body.innerHTML;

}

/* =====================================
   TEXT HELPERS
===================================== */

function escapeHTML(text){

  return String(text)
    .replace(/&/g,"&amp;")
    .replace(/</g,"&lt;")
    .replace(/>/g,"&gt;")
    .replace(/"/g,"&quot;")
    .replace(/'/g,"&#039;");

}

function plainTextToHTML(text){

  return String(text)
    .split(/\r?\n/)
    .map(line => {

      if(!line.trim()){
        return "<p>&nbsp;</p>";
      }

      return "<p>" + escapeHTML(line) + "</p>";

    })
    .join("");

}

/* =====================================
   JSON CONTENT READER
===================================== */

function jsonToHTML(data){

  // JSON-এর content সরাসরি string হলে

  if(typeof data === "string"){
    return plainTextToHTML(data);
  }

  // content বা html ফিল্ড

  if(data && !Array.isArray(data)){

    if(typeof data.html === "string"){
      return sanitizeHTML(data.html);
    }

    if(typeof data.content === "string"){
      return plainTextToHTML(data.content);
    }

    if(Array.isArray(data.content)){
      data = data.content;
    }

    else if(Array.isArray(data.chapters)){
      data = data.chapters;
    }

    else if(Array.isArray(data.paragraphs)){
      data = data.paragraphs;
    }

    else{
      return "";
    }

  }

  if(!Array.isArray(data)){
    return "";
  }

  let html = "";

  data.forEach(item => {

    if(typeof item === "string"){

      html += plainTextToHTML(item);

      return;

    }

    if(!item || typeof item !== "object") return;

    // HTML ফিল্ড থাকলে

    if(typeof item.html === "string"){

      html += sanitizeHTML(item.html);

      return;

    }

    // সাধারণ text ফিল্ড

    if(typeof item.text === "string"){

      const type = item.type || "paragraph";

      if(type === "heading"){

        const level = Math.min(
          6,
          Math.max(1, Number(item.level) || 2)
        );

        html +=
          `<h${level}>${escapeHTML(item.text)}</h${level}>`;

      }else{

        html += "<p>" + escapeHTML(item.text) + "</p>";

      }

    }

  });

  return html;

}

/* =====================================
   LOAD READING CONTENT
===================================== */

async function loadReadingText(){

  if(contentLoaded) return;

  originalHTML = readText.innerHTML;

  const sources = [
    ...readText.querySelectorAll("[data-url], [data-src]")
  ];

  try{

    if(sources.length){

      let finalHTML = "";

      for(const element of sources){

        const url =
          element.dataset.url ||
          element.dataset.src ||
          element.getAttribute("href") ||
          element.getAttribute("src");

        if(!url){

          finalHTML += element.innerHTML;

          continue;

        }

        const fallback = element.innerHTML.trim();

        try{

          const response = await fetch(url,{
            cache:"no-store"
          });

          if(!response.ok){
            throw new Error("HTTP " + response.status);
          }

          const content = await response.text();

          const cleanContent = content.trim();

          if(!cleanContent){
            throw new Error("Empty content");
          }

          const isJSON =
            /\.json(?:[?#].*)?$/i.test(url) ||
            response.headers.get("content-type")?.includes("json") ||
            cleanContent.startsWith("{") ||
            cleanContent.startsWith("[");

          const isHTML =
            /\.html?(?:[?#].*)?$/i.test(url) ||
            /<html|<body|<p[\s>]|<div[\s>]/i.test(cleanContent);

          if(isJSON){

            const data = JSON.parse(cleanContent);

            finalHTML += jsonToHTML(data);

          }else if(isHTML){

            const parser = new DOMParser();

            const doc = parser.parseFromString(
              cleanContent,
              "text/html"
            );

            finalHTML += sanitizeHTML(
              doc.body.innerHTML
            );

          }else{

            // TXT বা সাধারণ লেখা

            finalHTML += plainTextToHTML(cleanContent);

          }

        }catch(error){

          console.warn("Content loading failed:",error);

          // URL ব্যর্থ হলে fallback HTML

          finalHTML += fallback;

        }

      }

      readText.innerHTML = sanitizeHTML(finalHTML);

    }else{

      // সরাসরি HTML

      readText.innerHTML = sanitizeHTML(originalHTML);

    }

    contentLoaded = true;

    prepareSentences();

  }catch(error){

    console.error("Reading loader error:",error);

  }

}

/* =====================================
   SENTENCE PREPARATION
   HTML FORMATTING PRESERVED
===================================== */

function prepareSentences(){

  // আগের highlight সরানো

  readText.querySelectorAll(".sentence").forEach(el => {

    const parent = el.parentNode;

    while(el.firstChild){
      parent.insertBefore(el.firstChild,el);
    }

    parent.removeChild(el);

  });

  const walker = document.createTreeWalker(
    readText,
    NodeFilter.SHOW_TEXT
  );

  const textNodes = [];

  let fullText = "";
  let node;

  // সব text node সংগ্রহ

  while(node = walker.nextNode()){

    if(!node.nodeValue.trim()) continue;

    const start = fullText.length;

    fullText += node.nodeValue;

    textNodes.push({
      node:node,
      start:start,
      end:fullText.length
    });

  }

  originalText = fullText
    .replace(/\s+/g," ")
    .trim();

  // বাক্য তৈরি

  sentences = originalText
    .split(/(?<=[।?!])\s*/)
    .map(s => s.trim())
    .filter(Boolean);

  sentenceElements = [];

  // প্রতিটি text node-এর মূল offset
  // ও পরিষ্কার text-এর offset মিলানো

  let normalized = "";
  let normalizedMap = [];

  textNodes.forEach(entry => {

    const value = entry.node.nodeValue;

    for(let i = 0; i < value.length; i++){

      const char = value[i];

      if(/\s/.test(char)){

        if(normalized.length &&
           normalized[normalized.length-1] !== " "){

          normalized += " ";

          normalizedMap.push({
            node:entry.node,
            offset:i
          });

        }

      }else{

        normalized += char;

        normalizedMap.push({
          node:entry.node,
          offset:i
        });

      }

    }

  });

  normalized = normalized.trim();

  // প্রতিটি বাক্যের শুরু ও শেষ অবস্থান

  let ranges = [];
  let searchPosition = 0;

  sentences.forEach((sentence,index)=>{

    const start = normalized.indexOf(
      sentence,
      searchPosition
    );

    if(start === -1) return;

    const end = start + sentence.length;

    ranges.push({
      index:index,
      start:start,
      end:end
    });

    searchPosition = end;

  });

  // HTML-এর ভেতরে sentence span তৈরি
  // formatting বজায় থাকবে

  const fragments = new Map();

  textNodes.forEach(entry => {

    const value = entry.node.nodeValue;

    const positions = [];

    normalizedMap.forEach((map,i)=>{

      if(map.node === entry.node){
        positions.push({
          normalizedIndex:i,
          nodeOffset:map.offset
        });
      }

    });

    if(!positions.length) return;

    const parts = [];

    let last = 0;

    ranges.forEach(range=>{

      const matched = positions.filter(p =>
        p.normalizedIndex >= range.start &&
        p.normalizedIndex < range.end
      );

      if(!matched.length) return;

      const first = matched[0].nodeOffset;
      const final = matched[matched.length-1].nodeOffset + 1;

      if(first > last){

        parts.push(
          document.createTextNode(
            value.slice(last,first)
          )
        );

      }

      const span = document.createElement("span");

      span.className = "sentence";
      span.dataset.index = range.index;

      span.textContent = value.slice(first,final);

      parts.push(span);

      if(!sentenceElements[range.index]){
        sentenceElements[range.index] = [];
      }

      sentenceElements[range.index].push(span);

      last = final;

    });

    if(last < value.length){

      parts.push(
        document.createTextNode(
          value.slice(last)
        )
      );

    }

    fragments.set(entry.node,parts);

  });

  // DOM আপডেট

  fragments.forEach((parts,originalNode)=>{

    const parent = originalNode.parentNode;

    if(!parent) return;

    parts.forEach(part=>{
      parent.insertBefore(part,originalNode);
    });

    parent.removeChild(originalNode);

  });

  currentIndex = 0;

  updateProgress();

}

/* =====================================
   DISPLAY PROGRESS
===================================== */

function banglaNumber(number){

  return String(number).replace(
    /\d/g,
    d=>"০১২৩৪৫৬৭৮৯"[d]
  );

}

function updateProgress(){

  const total = sentences.length;

  const done = Math.min(currentIndex,total);

  const percentage = total
    ? (done / total) * 100
    : 0;

  progressFill.style.width = percentage + "%";

  progressLabel.textContent =
    `পড়া হচ্ছে: ${banglaNumber(done)} / ${banglaNumber(total)}`;

  audioProgressFill.style.width = percentage + "%";

}

/* =====================================
   SENTENCE HIGHLIGHT
===================================== */

function highlightSentence(index){

  readText.querySelectorAll(".sentence.active")
    .forEach(el=>{
      el.classList.remove("active");
    });

  const activeElements = sentenceElements[index] || [];

  if(!activeElements.length) return;

  activeElements.forEach(el=>{
    el.classList.add("active");
  });

  activeElements[0].scrollIntoView({
    behavior:"smooth",
    block:"center"
  });

}

/* =====================================
   VOICE SELECTION
===================================== */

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

/* =====================================
   SPEECH
===================================== */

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

    if(
      event.error !== "canceled" &&
      event.error !== "interrupted"
    ){

      pauseReading();

    }

  };

  speechSynthesis.speak(utterance);

}

/* =====================================
   PLAY
===================================== */

async function startReading(){

  if(isPlaying) return;

  if(!contentLoaded){

    await loadReadingText();

  }

  if(!sentences.length) return;

  if(!("speechSynthesis" in window)){

    alert("আপনার ব্রাউজারে ভয়েস রিডার সাপোর্ট নেই।");

    return;

  }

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

/* =====================================
   PAUSE
===================================== */

function pauseReading(){

  if(!isPlaying) return;

  isPlaying = false;

  speechSynthesis.cancel();

  session++;

  elapsedBefore +=
    (Date.now()-startedAt)/1000;

  clearInterval(timer);

  playButton.innerHTML =
    '<i class="fa-solid fa-play"></i>';

  music.pause();

}

/* =====================================
   PLAY / PAUSE
===================================== */

playButton.addEventListener("click",()=>{

  if(isPlaying){

    pauseReading();

  }else{

    startReading();

  }

});

/* =====================================
   FINISH
===================================== */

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

/* =====================================
   TIME
===================================== */

function updateTime(){

  const elapsed =
    elapsedBefore + (Date.now()-startedAt)/1000;

  const minutes = Math.floor(elapsed/60);

  const seconds = Math.floor(elapsed%60);

  timeDisplay.textContent =
    String(minutes).padStart(2,"0") + ":" +
    String(seconds).padStart(2,"0");

}

/* =====================================
   SPEED CONTROL
===================================== */

speedButton.addEventListener("click",()=>{

  const speeds = [
    0.7,0.8,0.9,1,1.1,1.2,1.3
  ];

  let index = speeds.indexOf(SPEECH_RATE);

  SPEECH_RATE = speeds[
    (index+1)%speeds.length
  ];

  speedButton.textContent =
    SPEECH_RATE+"x";

  if(isPlaying){

    playCurrentSentence();

  }

});

/* =====================================
   DOWNLOAD TEXT
===================================== */

function downloadText(){

  if(!contentLoaded){

    loadReadingText().then(()=>{

      downloadLoadedText();

    });

    return;

  }

  downloadLoadedText();

}

function downloadLoadedText(){

  const blob = new Blob(
    [originalText],
    {
      type:"text/plain;charset=utf-8"
    }
  );

  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");

  a.href = url;

  a.download = "bangla-reading.txt";

  document.body.appendChild(a);

  a.click();

  a.remove();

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

/* =====================================
   INITIALIZATION
===================================== */

music.volume = MUSIC_VOLUME;

loadReadingText();
