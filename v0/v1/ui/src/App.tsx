import { useState, useCallback, useEffect, useRef } from 'react'

// Mock data for job listings
const mockJobListings = [
  {
    id: 1,
    company: '서울희망복지센터',
    position: '사무보조',
    location: '서울 마포구',
    employmentType: '계약직',
    salary: '월 220만원',
    experience: '경력 무관',
    education: '고졸 이상',
    period: '2026.05.01 ~ 2026.05.31',
  },
  {
    id: 2,
    company: '함께일하는회사',
    position: '고객상담',
    location: '경기 성남시',
    employmentType: '정규직',
    salary: '월 240만원',
    experience: '신입 가능',
    education: '학력 무관',
    period: '2026.05.03 ~ 2026.06.02',
  },
  {
    id: 3,
    company: '밝은물류',
    position: '물류 보조',
    location: '인천 남동구',
    employmentType: '시간제',
    salary: '시급 12,000원',
    experience: '무관',
    education: '학력 무관',
    period: '2026.05.05 ~ 2026.05.25',
  },
]

// Voice mode states
type VoiceModeStatus = 
  | 'idle'              // 대기 중
  | 'voice-ready'       // 음성 모드 준비됨
  | 'speaking-guide'    // 안내 음성 출력 중
  | 'listening'         // 듣는 중
  | 'recognized'        // 음성 인식 완료
  | 'searching'         // 검색 중
  | 'speaking-results'  // 검색 결과 읽는 중
  | 'waiting-command'   // 다음 음성 명령 대기 중
  | 'error'             // 오류

interface ExtractedConditions {
  region?: string
  jobType?: string
  employmentType?: string
  keyword?: string
}

// Voice announcements
const VOICE_MESSAGES = {
  welcome: '어서오세요. 이어드림에 오신 것을 환영합니다. 화면을 빠르게 3번 터치하면 음성 검색 모드가 시작됩니다.',
  voiceModeStart: '이어드림 음성 모드를 시작합니다.',
  searchPrompt: '원하는 일자리를 말씀해 주세요.',
  searching: '말씀하신 조건으로 공고를 찾고 있습니다.',
  resultsFound: (count: number) => `검색 결과 ${count}개를 찾았습니다. 지금부터 읽어드릴게요.`,
  resultsComplete: '검색 결과를 모두 읽었습니다. 다시 검색하려면 원하는 조건을 말씀해 주세요.',
  recognitionFailed: '음성을 인식하지 못했습니다. 다시 말씀해 주세요.',
  voiceModeEnd: '음성 검색을 종료합니다.',
  repeatResults: '검색 결과를 다시 읽어드리겠습니다.',
  newSearch: '새로운 검색을 시작합니다. 원하는 일자리를 말씀해 주세요.',
}

function App() {
  const [voiceStatus, setVoiceStatus] = useState<VoiceModeStatus>('idle')
  const [, setRecognizedText] = useState('')
  const [, setExtractedConditions] = useState<ExtractedConditions | null>(null)
  const [searchResults, setSearchResults] = useState<typeof mockJobListings | null>(null)
  const [, setErrorMessage] = useState('')
  const [tapCount, setTapCount] = useState(0)
  const [hasPlayedWelcome, setHasPlayedWelcome] = useState(false)
  
  // Refs for speech APIs
  const recognitionRef = useRef<SpeechRecognition | null>(null)
  const tapTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const isVoiceModeActiveRef = useRef(false)

  // Check for speech API support
  const isSpeechRecognitionSupported = typeof window !== 'undefined' && 
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window)

  // Speak text using TTS
  const speak = useCallback((text: string, onEnd?: () => void) => {
    const synth = window.speechSynthesis
    if (!synth) {
      setTimeout(() => onEnd?.(), 1000)
      return
    }

    // Cancel any ongoing speech
    synth.cancel()

    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'ko-KR'
    utterance.rate = 0.9
    utterance.pitch = 1
    
    utterance.onend = () => {
      onEnd?.()
    }
    
    utterance.onerror = () => {
      onEnd?.()
    }

    // Chrome requires a small delay after cancel before speaking
    setTimeout(() => {
      synth.speak(utterance)
      
      // Chrome bug: sometimes speech gets stuck
      const checkInterval = setInterval(() => {
        if (!synth.speaking && !synth.pending) {
          clearInterval(checkInterval)
        } else if (synth.paused) {
          synth.resume()
        }
      }, 100)
      
      setTimeout(() => clearInterval(checkInterval), 30000)
    }, 100)
  }, [])

  // Stop speaking
  const stopSpeaking = useCallback(() => {
    window.speechSynthesis?.cancel()
  }, [])

  // Start speech recognition
  const startRecognition = useCallback(() => {
    if (!isSpeechRecognitionSupported) {
      setVoiceStatus('listening')
      setTimeout(() => {
        const mockTexts = [
          '서울에서 사무직 일자리 찾아줘',
          '다시 읽어줘',
          '다른 조건으로 검색할래',
          '검색 종료'
        ]
        const randomText = mockTexts[Math.floor(Math.random() * mockTexts.length)]
        handleRecognitionResult(randomText)
      }, 3000)
      return
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    const recognition = new SpeechRecognition()
    
    recognition.lang = 'ko-KR'
    recognition.continuous = false
    recognition.interimResults = false

    let hasResult = false

    recognition.onresult = (event) => {
      hasResult = true
      const transcript = event.results[0][0].transcript
      handleRecognitionResult(transcript)
    }

    recognition.onerror = () => {
      hasResult = true
      setVoiceStatus('error')
      setErrorMessage(VOICE_MESSAGES.recognitionFailed)
      speak(VOICE_MESSAGES.recognitionFailed, () => {
        if (isVoiceModeActiveRef.current) {
          setTimeout(() => {
            setVoiceStatus('listening')
            startRecognition()
          }, 500)
        }
      })
    }

    recognition.onend = () => {
      if (!hasResult && isVoiceModeActiveRef.current) {
        setVoiceStatus('error')
        setErrorMessage(VOICE_MESSAGES.recognitionFailed)
        speak(VOICE_MESSAGES.recognitionFailed, () => {
          if (isVoiceModeActiveRef.current) {
            setTimeout(() => {
              setVoiceStatus('listening')
              startRecognition()
            }, 500)
          }
        })
      }
    }

    recognitionRef.current = recognition
    setVoiceStatus('listening')
    recognition.start()
  }, [isSpeechRecognitionSupported, speak])

  // Stop recognition
  const stopRecognition = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.abort()
      recognitionRef.current = null
    }
  }, [])

  // Handle recognition result
  const handleRecognitionResult = useCallback((transcript: string) => {
    setRecognizedText(transcript)
    
    const lowerTranscript = transcript.toLowerCase()
    
    if (lowerTranscript.includes('다시 읽어') || lowerTranscript.includes('다시 들려')) {
      if (searchResults && searchResults.length > 0) {
        setVoiceStatus('speaking-results')
        speak(VOICE_MESSAGES.repeatResults, () => {
          readSearchResults(searchResults)
        })
      } else {
        speak('읽어드릴 검색 결과가 없습니다. 원하는 일자리를 말씀해 주세요.', () => {
          setVoiceStatus('listening')
          setTimeout(() => startRecognition(), 500)
        })
      }
      return
    }
    
    if (lowerTranscript.includes('다른 조건') || lowerTranscript.includes('새로 검색') || lowerTranscript.includes('다시 검색')) {
      setSearchResults(null)
      setExtractedConditions(null)
      setRecognizedText('')
      setVoiceStatus('speaking-guide')
      speak(VOICE_MESSAGES.newSearch, () => {
        setVoiceStatus('listening')
        setTimeout(() => startRecognition(), 500)
      })
      return
    }
    
    if (lowerTranscript.includes('검색 종료') || lowerTranscript.includes('종료')) {
      endVoiceMode()
      return
    }
    
    setVoiceStatus('recognized')
    processSearchQuery(transcript)
  }, [searchResults, speak, startRecognition])

  // Process search query
  const processSearchQuery = useCallback((query: string) => {
    setVoiceStatus('searching')
    speak(VOICE_MESSAGES.searching, () => {
      const conditions: ExtractedConditions = {}
      if (query.includes('서울')) conditions.region = '서울'
      if (query.includes('경기')) conditions.region = '경기'
      if (query.includes('인천')) conditions.region = '인천'
      if (query.includes('사무')) conditions.jobType = '사무직'
      if (query.includes('상담')) conditions.jobType = '상담'
      if (query.includes('물류')) conditions.jobType = '물류'
      if (query.includes('정규')) conditions.employmentType = '정규직'
      if (query.includes('계약')) conditions.employmentType = '계약직'
      
      setExtractedConditions(Object.keys(conditions).length > 0 ? conditions : { keyword: query })
      
      const filtered = mockJobListings.filter(job => 
        job.location.includes(query) || 
        job.position.includes(query) || 
        job.company.includes(query) ||
        (query.includes('서울') && job.location.includes('서울')) ||
        (query.includes('경기') && job.location.includes('경기')) ||
        (query.includes('인천') && job.location.includes('인천')) ||
        (query.includes('사무') && job.position.includes('사무')) ||
        (query.includes('상담') && job.position.includes('상담')) ||
        (query.includes('물류') && job.position.includes('물류'))
      )
      
      const results = filtered.length > 0 ? filtered : mockJobListings
      setSearchResults(results)
      
      speak(VOICE_MESSAGES.resultsFound(results.length), () => {
        setVoiceStatus('speaking-results')
        readSearchResults(results)
      })
    })
  }, [speak])

  // Read search results aloud
  const readSearchResults = useCallback((results: typeof mockJobListings) => {
    const resultsText = results.map((job, index) => 
      `${index + 1}번째 공고. ${job.company}에서 ${job.position}을 모집합니다. ` +
      `근무지역 ${job.location}, ${job.employmentType}, ${job.salary}. ` +
      `요구경력 ${job.experience}, 요구학력 ${job.education}. ` +
      `모집기간 ${job.period}.`
    ).join(' ')
    
    speak(resultsText, () => {
      setVoiceStatus('waiting-command')
      speak(VOICE_MESSAGES.resultsComplete, () => {
        setTimeout(() => {
          if (isVoiceModeActiveRef.current) {
            setVoiceStatus('listening')
            startRecognition()
          }
        }, 500)
      })
    })
  }, [speak, startRecognition])

  // Start voice mode
  const startVoiceMode = useCallback(() => {
    isVoiceModeActiveRef.current = true
    setVoiceStatus('voice-ready')
    setErrorMessage('')
    
    speak(VOICE_MESSAGES.voiceModeStart, () => {
      setVoiceStatus('speaking-guide')
      speak(VOICE_MESSAGES.searchPrompt, () => {
        setVoiceStatus('listening')
        setTimeout(() => startRecognition(), 500)
      })
    })
  }, [speak, startRecognition])

  // End voice mode
  const endVoiceMode = useCallback(() => {
    isVoiceModeActiveRef.current = false
    stopSpeaking()
    stopRecognition()
    
    speak(VOICE_MESSAGES.voiceModeEnd, () => {
      setVoiceStatus('idle')
    })
  }, [speak, stopSpeaking, stopRecognition])

  // Play welcome message on first tap
  const playWelcomeMessage = useCallback(() => {
    if (hasPlayedWelcome) return
    setHasPlayedWelcome(true)
    speak(VOICE_MESSAGES.welcome)
  }, [hasPlayedWelcome, speak])

  // Triple tap detection
  useEffect(() => {
    const handleTap = () => {
      // Play welcome message on first tap
      playWelcomeMessage()

      setTapCount(prev => {
        const newCount = prev + 1
        
        if (tapTimeoutRef.current) {
          clearTimeout(tapTimeoutRef.current)
        }
        
        tapTimeoutRef.current = setTimeout(() => {
          setTapCount(0)
        }, 1200)
        
        if (newCount >= 3) {
          setTapCount(0)
          if (tapTimeoutRef.current) {
            clearTimeout(tapTimeoutRef.current)
          }
          
          if (isVoiceModeActiveRef.current) {
            endVoiceMode()
          } else {
            startVoiceMode()
          }
        }
        
        return newCount
      })
    }

    document.addEventListener('touchstart', handleTap)
    document.addEventListener('click', handleTap)
    
    return () => {
      document.removeEventListener('touchstart', handleTap)
      document.removeEventListener('click', handleTap)
      if (tapTimeoutRef.current) {
        clearTimeout(tapTimeoutRef.current)
      }
    }
  }, [startVoiceMode, endVoiceMode, playWelcomeMessage])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopSpeaking()
      stopRecognition()
    }
  }, [stopSpeaking, stopRecognition])

  // Get status display message
  const getStatusMessage = () => {
    switch (voiceStatus) {
      case 'idle':
        return '화면을 3번 터치하세요'
      case 'voice-ready':
        return '음성 모드 준비 중...'
      case 'speaking-guide':
        return '안내 중...'
      case 'listening':
        return '듣고 있습니다'
      case 'recognized':
        return '인식 완료'
      case 'searching':
        return '검색 중...'
      case 'speaking-results':
        return '결과 읽는 중...'
      case 'waiting-command':
        return '대기 중'
      case 'error':
        return '다시 말씀해 주세요'
      default:
        return ''
    }
  }

  return (
    <div
      className="min-h-screen bg-black text-white flex flex-col items-center justify-center select-none relative"
      style={{ touchAction: 'manipulation' }}
    >
      {/* Logo - top left */}
      <div className="absolute top-6 left-6">
        <h1 className="text-2xl font-light tracking-wide text-white/80">
          Ear Dream
        </h1>
      </div>

      {/* Tap count - large and centered */}
      <div 
        className="text-center"
        aria-live="polite"
        aria-atomic="true"
      >
        {tapCount > 0 && (
          <p className="text-9xl font-bold mb-8">
            {tapCount}
          </p>
        )}
        
        <p className="text-3xl font-medium">
          {getStatusMessage()}
        </p>
      </div>
    </div>
  )
}

export default App
