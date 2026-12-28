import { usePhoneLayout } from '../hooks/usePhoneLayout';
import DesktopLanguageSelector from './DesktopLanguageSelector';
import { useEffect, useRef } from 'react';
import { Check, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext.jsx';

const languages = [
  ['te', 'తెలుగు', 'Telugu'], ['hi', 'हिन्दी', 'Hindi'], ['en', 'English', ''],
  ['ta', 'தமிழ்', 'Tamil'], ['bn', 'বাংলা', 'Bengali'],
];

export default function LanguageSelectorModal(props) {
  const isPhone = usePhoneLayout();
  return isPhone ? <PhoneLanguageSelector {...props}/> : <DesktopLanguageSelector {...props}/>;
}

function PhoneLanguageSelector({ isOpen, onClose }) {
  const { language, setLanguage, isSelectingLanguage, setIsSelectingLanguage } = useLanguage();
  const dialog = useRef(null);
  const open = isOpen || isSelectingLanguage;
  useEffect(() => {
    if (open) dialog.current.showModal();
    else dialog.current.close();
  }, [open]);
  function close() {
    setIsSelectingLanguage(false);
    onClose?.();
  }
  return <dialog ref={dialog} aria-labelledby="choose-language" className="language-glass notranslate" translate="no" onCancel={close}>
    <div><h2 id="choose-language">Choose a language</h2>
      <button aria-label="Close" onClick={close}><X size={19}/></button></div>
    {languages.map(([code, name, label]) =>
      <button key={code} aria-pressed={language === code} onClick={() => { setLanguage(code); close(); }}>
        <span lang={code}>{name}</span><small>{label}</small>{language === code && <Check size={19}/>}
      </button>)}
  </dialog>;
}
