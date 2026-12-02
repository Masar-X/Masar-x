// @ts-nocheck: Deno runtime types
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.117.2'
import { GoogleGenerativeAI } from "https://esm.sh/@google/generative-ai@0.24.1"
import { buildCorsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/auth.ts';
import { checkRateLimit } from '../_shared/net.ts';
import {
  SUMMARIZE_DATA_RULE,
  buildConversationText,
  wrapConversationChannel,
} from './pure.ts';

interface ImportantMessage {
  id: string;
  content: string;
  sender_id: string;
  sender_name: string;
  created_at: string;
  context: string;
}

type AiImportantMessage = {
  content?: string;
  sender_name?: string;
  context?: string;
};

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: buildCorsHeaders(req) })
  }

  try {
    // Initialize Supabase client
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      {
        global: {
          headers: { Authorization: req.headers.get('Authorization')! },
        },
      }
    )

    // Get the user from the request
    const {
      data: { user },
    } = await supabaseClient.auth.getUser()

    if (!user) {
      // Contract 401 (not a 500 through the generic catch): unauthenticated
      // callers get the standard unauthorized shape like the upload-style
      // functions.
      return new Response(
        JSON.stringify({ error: 'Unauthorized', success: false }),
        {
          headers: { ...buildCorsHeaders(req), 'Content-Type': 'application/json' },
          status: 401,
        }
      )
    }

    // Rate limit: this function is a direct-to-mobile Gemini spend surface
    // (the web proxy path is browser-gated; mobile reaches it directly).
    // Mirror ai-chat's per-user cap — 10 requests/min/user, fail-open per
    // repo convention F12 with a loud log so the gap stays visible.
    try {
      const allowed = await checkRateLimit(createAdminClient(), {
        identifier: user.id,
        endpoint: 'summarize_chat',
        maxRequests: 10,
        windowMinutes: 1,
      })
      if (allowed === false) {
        return new Response(
          JSON.stringify({ error: 'Rate limit exceeded', success: false }),
          {
            headers: { ...buildCorsHeaders(req), 'Content-Type': 'application/json' },
            status: 429,
          }
        )
      }
    } catch (rateError) {
      console.error(
        '[summarize-chat] rate limit check failed:',
        rateError instanceof Error ? rateError.message : 'unknown'
      )
    }

    // Payload cap: the request body is just { chatId } — a 64 KB ceiling
    // is generous; reject larger bodies instead of buffering them.
    const rawBody = await req.text()
    if (rawBody.length > 64 * 1024) {
      return new Response(
        JSON.stringify({ error: 'Payload too large', success: false }),
        {
          headers: { ...buildCorsHeaders(req), 'Content-Type': 'application/json' },
          status: 413,
        }
      )
    }
    const { chatId } = JSON.parse(rawBody) as { chatId?: string }

    if (!chatId) {
      throw new Error('Chat ID is required')
    }

    // Verify user has access to this chat
    const { data: chatParticipant, error: participantError } = await supabaseClient
      .from('chat_participants')
      .select('chat_id')
      .eq('chat_id', chatId)
      .eq('user_id', user.id)
      .single()

    if (participantError || !chatParticipant) {
      throw new Error('Access denied: User is not a participant in this chat')
    }

    // Get recent messages for summarization (last 50 messages)
    const { data: messages, error: messagesError } = await supabaseClient
      .from('messages')
      .select(`
        id,
        content,
        sender_id,
        created_at,
        sender:auth.users!messages_sender_id_fkey(id, email, raw_user_meta_data)
      `)
      .eq('chat_id', chatId)
      .order('created_at', { ascending: false })
      .limit(50)

    if (messagesError) {
      throw messagesError
    }

    if (!messages || messages.length === 0) {
      return new Response(
        JSON.stringify({ message: 'No messages to summarize' }),
        {
          headers: { ...buildCorsHeaders(req), 'Content-Type': 'application/json' },
          status: 200,
        }
      )
    }

    // Reverse messages to chronological order
    const chronologicalMessages = messages.reverse()

    // Initialize Gemini AI
    const genAI = new GoogleGenerativeAI(Deno.env.get('GEMINI_API_KEY') ?? '')
    // Spec 050 (issue #242): the conversation is DATA between users — the
    // data rule rides on systemInstruction so message content cannot
    // overwrite the summarization task or the JSON contract.
    const model = genAI.getGenerativeModel({
      // gemini-pro is retired from the API (404 on v1beta) — issue #380.
      model: 'gemini-2.5-flash',
      systemInstruction: SUMMARIZE_DATA_RULE,
    })

    // Prepare conversation text for AI analysis — sender names sanitized,
    // per-message + total caps (spec 050; caps live in pure.ts, tested
    // offline).
    const conversationText = buildConversationText(
      chronologicalMessages.map(msg => ({
        senderName:
          msg.sender?.raw_user_meta_data?.display_name ||
          msg.sender?.raw_user_meta_data?.name ||
          msg.sender?.email?.split('@')[0],
        content: msg.content,
      })),
    )

    // AI Prompt for summarization and important message detection
    const prompt = `
    قم بتحليل المحادثة التالية وأعد:

    1. ملخصاً موجزاً للمحادثة باللغة العربية (لا يتجاوز 200 كلمة)
    2. تحديد الرسائل المهمة مع السياق الكامل لكل رسالة مهمة

    المحادثة:
    ${wrapConversationChannel(conversationText)}

    يرجى تقديم النتيجة بتنسيق JSON بالشكل التالي:
    {
      "summary": "الملخص هنا",
      "important_messages": [
        {
          "id": "message_id",
          "content": "محتوى الرسالة",
          "sender_name": "اسم المرسل",
          "context": "السياق المحيط بالرسالة المهمة"
        }
      ]
    }

    معايير تحديد الرسائل المهمة:
    - الرسائل التي تحتوي على قرارات أو اتفاقيات
    - الرسائل التي تحتوي على معلومات مهمة أو حقائق
    - الرسائل التي تحتوي على طلبات أو وعود
    - الرسائل التي تحتوي على أسئلة مهمة أو إجابات حاسمة
    - الرسائل التي تظهر تغييراً في الرأي أو التوجه
    `

    // Generate AI response
    const result = await model.generateContent(prompt)
    const response = await result.response
    const aiResponseText = response.text()

    // Parse AI response
    let aiAnalysis
    try {
      // Extract JSON from the response (AI might add extra text)
      const jsonMatch = aiResponseText.match(/\{[\s\S]*\}/)
      if (jsonMatch) {
        aiAnalysis = JSON.parse(jsonMatch[0])
      } else {
        aiAnalysis = JSON.parse(aiResponseText)
      }
    } catch (parseError) {
      console.error('Error parsing AI response:', parseError)
      // Fallback analysis
      aiAnalysis = {
        summary: 'تم تحليل المحادثة بواسطة الذكاء الاصطناعي',
        important_messages: []
      }
    }

    // Prepare important messages with full context
    const importantMessages: ImportantMessage[] = aiAnalysis.important_messages?.map((msg: unknown) => {
      const msgObj = (typeof msg === 'object' && msg !== null)
        ? (msg as AiImportantMessage)
        : null
      if (!msgObj || typeof msgObj.content !== 'string' || typeof msgObj.sender_name !== 'string') {
        return null
      }
      // Find the original message to get full details
      const originalMessage = chronologicalMessages.find(m => {
        const senderName = m.sender?.raw_user_meta_data?.display_name ||
          m.sender?.raw_user_meta_data?.name ||
          m.sender?.email?.split('@')[0] ||
          'مستخدم'
        return m.content === msgObj.content && senderName === msgObj.sender_name
      })

      if (originalMessage) {
        return {
          id: originalMessage.id,
          content: originalMessage.content,
          sender_id: originalMessage.sender_id,
          sender_name: msgObj.sender_name,
          created_at: originalMessage.created_at,
          context: (typeof msgObj.context === 'string' && msgObj.context.trim() !== '' ? msgObj.context : originalMessage.content)
        }
      }

      return null
    }).filter(Boolean) || []

    // Get the last processed message ID
    const lastMessageId = chronologicalMessages[chronologicalMessages.length - 1]?.id

    // Save AI summary to database
    const { error: summaryError } = await supabaseClient
      .from('ai_summaries')
      .insert({
        chat_id: chatId,
        summary_content: aiAnalysis.summary,
        important_messages: importantMessages,
        last_message_id: lastMessageId,
      })

    if (summaryError) {
      throw summaryError
    }

    return new Response(
      JSON.stringify({
        success: true,
        summary: aiAnalysis.summary,
        important_messages_count: importantMessages.length,
        message: 'تم إنشاء ملخص الذكاء الاصطناعي بنجاح'
      }),
      {
        headers: { ...buildCorsHeaders(req), 'Content-Type': 'application/json' },
        status: 200,
      }
    )

  } catch (error) {
    // Security hardening: never echo raw internal error text (Supabase/PG/
    // runtime messages) to the client — log server-side, return a generic
    // message (same posture as ai-chat's 500 path).
    console.error('Error in summarize-chat function:', error)
    return new Response(
      JSON.stringify({
        error: 'حدث خطأ في معالجة الطلب',
        success: false
      }),
      {
        headers: { ...buildCorsHeaders(req), 'Content-Type': 'application/json' },
        status: 500,
      }
    )
  }
})
