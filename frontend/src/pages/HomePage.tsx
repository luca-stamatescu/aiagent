import React from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle } from 'lucide-react'
import { Button } from "@/components/ui/button"
export default function HomePage() {

  return (
    <div className="flex flex-col min-h-screen">
      <main className="flex-grow">
        <section className="relative w-full overflow-hidden py-12 md:py-24 lg:py-32 xl:py-48">
          <img
            src="/home-background.avif"
            alt="Azure AI Agent hero background"
            className="absolute inset-0 h-full w-full object-cover"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/60 via-slate-900/35 to-slate-800/10" aria-hidden="true" />
          <div className="relative z-10 container px-4 md:px-6">
            <div className="flex flex-col items-center space-y-4 text-center">
              <div className="space-y-2">
                <h1 className="text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl lg:text-6xl/none text-white">
                  Build Your Custom Azure Voice Agent
                </h1>
                <p className="mx-auto max-w-[700px] text-zinc-100 md:text-xl">Build your own digital twin.</p>
              </div>
              <div className="space-x-4">
                <Button asChild size="lg">
                  <Link to="/voice">Start Voice Session</Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <a href="#features">Explore Features</a>
                </Button>
              </div>
            </div>
          </div>
        </section>
        <section id="features" className="w-full py-12 md:py-24 lg:py-32 bg-background">
          <div className="container px-4 md:px-6">
            <h2 className="text-3xl font-bold tracking-tighter sm:text-5xl text-center mb-12">Purpose-built for Azure AI Agent Service</h2>
            <div className="grid gap-10 sm:grid-cols-2 md:grid-cols-3">
              <div className="flex flex-col items-center text-center">
                <CheckCircle className="h-12 w-12 text-primary mb-4" />
                <h3 className="text-xl font-bold mb-2">Agent Orchestration</h3>
                <p className="text-muted-foreground">Bootstrap flows on Azure AI Agent Service and chain tools, memories, and grounding sources with built-in templates.</p>
              </div>
              <div className="flex flex-col items-center text-center">
                <CheckCircle className="h-12 w-12 text-primary mb-4" />
                <h3 className="text-xl font-bold mb-2">Voice Customization</h3>
                <p className="text-muted-foreground">Spin up natural, on-brand voices using Azure Neural Voice or keep things simple with default VoiceLive personas.</p>
              </div>
              <div className="flex flex-col items-center text-center">
                <CheckCircle className="h-12 w-12 text-primary mb-4" />
                <h3 className="text-xl font-bold mb-2">Grounded Answers</h3>
                <p className="text-muted-foreground">Blend public web search with your internal knowledge via Azure AI Search so every response is trustworthy.</p>
              </div>
            </div>
          </div>
        </section>
        <section className="w-full py-12 md:py-24 lg:py-32 bg-muted">
          <div className="container px-4 md:px-6">
            <div className="flex flex-col items-center justify-center space-y-4 text-center">
              <div className="space-y-2">
                <h2 className="text-3xl font-bold tracking-tighter sm:text-5xl">Ground your agent in what matters</h2>
                <p className="mx-auto max-w-[600px] text-muted-foreground md:text-xl">
                  Connect VoiceLive to live internet signals plus curated company data indexed in Azure AI Search, then route actions through Azure AI Agent Service for reliable execution.
                </p>
              </div>
              <Button asChild size="lg">
                <Link to="/voice">
                  Get Started Now
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}