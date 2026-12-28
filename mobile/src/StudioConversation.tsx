import React, {useEffect, useRef, useState} from "react";
import {AppState, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import {Ionicons} from "@expo/vector-icons";
import * as Speech from "expo-speech";
import {api} from "./api";

type Draft = Record<string,string|number|null>;
type Line = {role:"assistant"|"user"; text:string; source?:string};
type Props = {language:string; initial:Draft; photo:string|null; apply:(draft:Draft)=>void; close:()=>void};
type Engine = typeof import("expo-speech-recognition").ExpoSpeechRecognitionModule;

export default function StudioConversation({language,initial,photo,apply,close}:Props) {
  const tr = (en:string,te:string)=>language==="te"?te:en;
  const locale = language+"-IN";
  const [draft,setDraft] = useState(initial);
  const [skipped,setSkipped] = useState<string[]>([]);
  const [cloud,setCloud] = useState(false);
  const [available,setAvailable] = useState(false);
  const [history,setHistory] = useState<Line[]>([]);
  const [input,setInput] = useState("");
  const [notice,setNotice] = useState("");
  const [active,setActive] = useState(false);
  const [busy,setBusy] = useState(false);
  const log = useRef<ScrollView>(null);
  const live = useRef(true);
  const pending = useRef(false);
  const epoch = useRef(0);
  const cancelMic = useRef<null|(()=>void)>(null);
  const current = useRef({listen,send});
  current.current = {listen,send};

  function stop(){
    epoch.current++;
    cancelMic.current?.();
    cancelMic.current=null;
    void Speech.stop().catch(()=>{});
    if(live.current)setActive(false);
  }
  useEffect(()=>{
    live.current=true;
    api.studioSummary().then(v=>{if(live.current)setAvailable(v.ai_available);}).catch(()=>{});
    const sub = AppState.addEventListener("change",state=>{if(state==="background")stop();});
    return ()=>{live.current=false;sub.remove();stop();};
  },[]);

  async function listen(){
    if(pending.current)return;
    stop();
    const id = epoch.current;
    setNotice(""); setActive(true);
    function failed(){
      if(id!==epoch.current)return;
      stop();
      setNotice(tr("Voice unavailable. Check permissions or type.","మైక్ అనుమతి చూసి ప్రయత్నించండి లేదా టైప్ చేయండి."));
    }
    try {
      const engine:Engine = require("expo-speech-recognition").ExpoSpeechRecognitionModule;
      const permission = await engine.requestPermissionsAsync();
      if(id!==epoch.current)return;
      if(!permission.granted){failed();return;}
      let words="";
      const result = engine.addListener("result",e=>{
        if(id!==epoch.current)return;
        const partial = e.results[0]?.transcript?.trim()||"";
        setInput(partial);
        if(e.isFinal)words=partial;
      });
      const error = engine.addListener("error",failed);
      const end = engine.addListener("end",()=>{
        if(id!==epoch.current)return;
        cleanup(); cancelMic.current=null;
        if(words)void current.current.send(words,true);
        else failed();
      });
      const timer = setTimeout(failed,25000);
      function cleanup(){
        clearTimeout(timer);result.remove();error.remove();end.remove();
      }
      cancelMic.current=()=>{cleanup();engine.abort();};
      engine.start({lang:locale,interimResults:true,maxAlternatives:1,continuous:false});
      setNotice(tr("Listening…","వింటున్నాను…"));
    } catch {failed();}
  }

  async function send(raw:string,spoken=false){
    const message=raw.trim();
    if(!message||pending.current)return;
    if(!spoken)stop();
    const id=epoch.current;
    const user:Line={role:"user",text:message};
    pending.current=true;setBusy(true);setNotice("");setInput("");
    setHistory([...history,user]);
    try {
      const result=await api.studioTurn({
        message,language,draft,skipped,
        history:history.filter(line=>line.source!=="records").slice(-10).map(({role,text})=>({role,text})),
        use_ai:cloud,photo:cloud?photo:null
      });
      if(!live.current)return;
      setDraft(result.draft);setSkipped(result.skipped);
      setHistory([...history,user,{role:"assistant",text:result.reply,source:result.source}]);
      if(spoken&&id===epoch.current){
        setNotice(tr("Speaking…","చెప్తున్నాను…"));
        const finish=()=>{if(id===epoch.current){stop();setNotice("");}};
        Speech.speak(result.reply,{
          language:locale,onError:finish,onStopped:finish,onDone:()=>{
            if(id!==epoch.current)return;
            if(result.source==="unavailable"){finish();return;}
            setTimeout(()=>{if(id===epoch.current)void current.current.listen();},300);
          }
        });
      }
    } catch {
      if(live.current){
        stop();setHistory(history);setInput(message);
        setNotice(tr("Check your connection and draft details, then retry.","ఇంటర్నెట్, వివరాలు చూసి మళ్లీ ప్రయత్నించండి."));
      }
    } finally {pending.current=false;if(live.current)setBusy(false);}
  }

  return <Modal visible animationType="slide" onRequestClose={close}>
    <SafeAreaView style={{flex:1,backgroundColor:"#fcf8f1"}}>
      <KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":"height"} style={s.container}>
        <View style={s.row}>
          <Text style={s.heading}>{tr("Ask AI","AI ని అడగండి")}</Text>
          <Pressable onPress={close} accessibilityLabel="Close" hitSlop={10}><Ionicons name="close" size={26}/></Pressable>
        </View>
        <View style={s.row}>
          <Text style={s.hint}>{available?tr("Use Gemini for chat, draft and cover photo","చాట్, వివరాలు, ఫోటో Geminiకి పంపండి"):tr("Guided mode · Gemini chat unavailable","గైడెడ్ మోడ్ · Gemini చాట్ అందుబాటులో లేదు")}</Text>
          {available&&<Switch value={cloud} disabled={busy} onValueChange={v=>{stop();setCloud(v);}}/>}
        </View>
        <ScrollView ref={log} style={{flex:1}} onContentSizeChange={()=>log.current?.scrollToEnd()}>
          <Text style={s.bubble}>{tr("What did you make? You can also ask about orders or pricing.","మీరు ఏం తయారు చేశారు? ధర, ఆర్డర్ల గురించి కూడా అడగొచ్చు.")}</Text>
          {history.map((item,i)=><Text key={i} selectable style={[s.bubble,item.role==="user"&&s.mine]}>{item.text}</Text>)}
          {busy&&<Text>…</Text>}
        </ScrollView>
        <View style={s.row}>
          {[tr("Orders","ఆర్డర్లు"),tr("Price","ధర"),tr("Skip","స్కిప్")].map(text=>
            <Pressable key={text} disabled={busy} style={s.pill} onPress={()=>send(text)}><Text>{text}</Text></Pressable>)}
        </View>
        <Text style={s.hint}>{notice || (active?tr("Tap stop to pause","ఆపడానికి నొక్కండి"):tr("Voice continues until stopped.","ఆపేవరకు మైక్ కొనసాగుతుంది."))}</Text>
        <View style={s.row}>
          <TextInput value={input} editable={!busy} onChangeText={setInput} onFocus={()=>{stop();setNotice("");}}
            placeholder={tr("Ask or answer…","ఇక్కడ అడగండి…")} style={s.input} maxLength={1000} onSubmitEditing={()=>send(input)}/>
          <Pressable disabled={busy&&!active} accessibilityLabel={active?"Stop voice":"Start voice"}
            onPress={active?()=>{stop();setNotice("");}:listen} style={s.pill}>
            <Ionicons name={active?"stop":"mic"} size={22} color="#78391f"/>
          </Pressable>
          <Pressable accessibilityLabel="Send" disabled={busy||!input.trim()} style={s.send} onPress={()=>send(input)}>
            <Ionicons name="arrow-up" size={22} color="white"/>
          </Pressable>
        </View>
        <Pressable disabled={busy} style={s.send} onPress={()=>{stop();apply(draft);}}>
          <Text style={{color:"white",fontWeight:"600",textAlign:"center"}} numberOfLines={2}>
            {tr("Review details","వివరాలు సరిచూడండి")}{draft.title?" · "+draft.title:""}
          </Text>
        </Pressable>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}

const s=StyleSheet.create({
  container:{flex:1,padding:16,gap:12},
  row:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8},
  heading:{fontSize:23,fontWeight:"700",color:"#71321a"},
  hint:{color:"#714431",fontSize:13,flexShrink:1},
  bubble:{alignSelf:"flex-start",maxWidth:"90%",fontSize:16,lineHeight:23,color:"#382317",backgroundColor:"white",padding:14,borderRadius:20,marginBottom:10},
  mine:{alignSelf:"flex-end",backgroundColor:"#743419",color:"white"},
  input:{flex:1,fontSize:16,padding:13,borderRadius:24,backgroundColor:"white",color:"#382317"},
  pill:{borderRadius:24,padding:12,backgroundColor:"#f2e5d6"},
  send:{borderRadius:24,padding:13,backgroundColor:"#80371a"}
});
