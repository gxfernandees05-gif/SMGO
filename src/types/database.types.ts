/**
 * GERADO AUTOMATICAMENTE — não edite à mão.
 * Fonte: supabase/migrations/*.sql
 * Regerar: npm run db:types
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      arquivos: {
        Row: {
          id: string;
          projeto_id: string | null;
          submission_id: string | null;
          form_field_id: string | null;
          nome: string;
          nome_original: string;
          storage_path: string;
          mime_type: string;
          tamanho_bytes: number;
          versao: number;
          checksum: string | null;
          uploaded_by: string;
          created_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          projeto_id?: string | null;
          submission_id?: string | null;
          form_field_id?: string | null;
          nome: string;
          nome_original: string;
          storage_path: string;
          mime_type: string;
          tamanho_bytes: number;
          versao?: number;
          checksum?: string | null;
          uploaded_by: string;
          created_at?: string;
          deleted_at?: string | null;
        };
        Update: {
          id?: string;
          projeto_id?: string | null;
          submission_id?: string | null;
          form_field_id?: string | null;
          nome?: string;
          nome_original?: string;
          storage_path?: string;
          mime_type?: string;
          tamanho_bytes?: number;
          versao?: number;
          checksum?: string | null;
          uploaded_by?: string;
          created_at?: string;
          deleted_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "arquivos_form_field_id_fkey";
            columns: ["form_field_id"];
            isOneToOne: false;
            referencedRelation: "form_fields";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "arquivos_projeto_id_fkey";
            columns: ["projeto_id"];
            isOneToOne: false;
            referencedRelation: "projetos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "arquivos_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "arquivos_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      auditoria: {
        Row: {
          id: number;
          usuario_id: string | null;
          usuario_email: string | null;
          acao: "login" | "logout" | "criacao" | "alteracao" | "exclusao" | "download" | "exportacao" | "upload" | "publicacao";
          entidade: string | null;
          entidade_id: string | null;
          descricao: string | null;
          ip: string | null;
          user_agent: string | null;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: number;
          usuario_id?: string | null;
          usuario_email?: string | null;
          acao: "login" | "logout" | "criacao" | "alteracao" | "exclusao" | "download" | "exportacao" | "upload" | "publicacao";
          entidade?: string | null;
          entidade_id?: string | null;
          descricao?: string | null;
          ip?: string | null;
          user_agent?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Update: {
          id?: number;
          usuario_id?: string | null;
          usuario_email?: string | null;
          acao?: "login" | "logout" | "criacao" | "alteracao" | "exclusao" | "download" | "exportacao" | "upload" | "publicacao";
          entidade?: string | null;
          entidade_id?: string | null;
          descricao?: string | null;
          ip?: string | null;
          user_agent?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "auditoria_usuario_id_fkey";
            columns: ["usuario_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      bairros: {
        Row: {
          id: string;
          nome: string;
          regiao: string | null;
          ativo: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          nome: string;
          regiao?: string | null;
          ativo?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          nome?: string;
          regiao?: string | null;
          ativo?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      coletas: {
        Row: {
          id: string;
          form_id: string;
          nome: string;
          abre_em: string;
          fecha_em: string;
          ativo: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          form_id: string;
          nome: string;
          abre_em: string;
          fecha_em: string;
          ativo?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          form_id?: string;
          nome?: string;
          abre_em?: string;
          fecha_em?: string;
          ativo?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "coletas_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "coletas_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      comentarios: {
        Row: {
          id: string;
          projeto_id: string;
          usuario_id: string;
          parent_id: string | null;
          texto: string;
          editado: boolean;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          projeto_id: string;
          usuario_id: string;
          parent_id?: string | null;
          texto: string;
          editado?: boolean;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          projeto_id?: string;
          usuario_id?: string;
          parent_id?: string | null;
          texto?: string;
          editado?: boolean;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "comentarios_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "comentarios";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comentarios_projeto_id_fkey";
            columns: ["projeto_id"];
            isOneToOne: false;
            referencedRelation: "projetos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comentarios_usuario_id_fkey";
            columns: ["usuario_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      configuracoes: {
        Row: {
          chave: string;
          valor: Json;
          descricao: string | null;
          categoria: string;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          chave: string;
          valor: Json;
          descricao?: string | null;
          categoria?: string;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: {
          chave?: string;
          valor?: Json;
          descricao?: string | null;
          categoria?: string;
          updated_by?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "configuracoes_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      departamentos: {
        Row: {
          id: string;
          secretaria_id: string;
          nome: string;
          sigla: string | null;
          descricao: string | null;
          ativo: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          secretaria_id: string;
          nome: string;
          sigla?: string | null;
          descricao?: string | null;
          ativo?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          secretaria_id?: string;
          nome?: string;
          sigla?: string | null;
          descricao?: string | null;
          ativo?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "departamentos_secretaria_id_fkey";
            columns: ["secretaria_id"];
            isOneToOne: false;
            referencedRelation: "secretarias";
            referencedColumns: ["id"];
          },
        ];
      };
      empresas: {
        Row: {
          id: string;
          razao_social: string;
          nome_fantasia: string | null;
          cnpj: string;
          email: string | null;
          telefone: string | null;
          endereco: string | null;
          ativo: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          razao_social: string;
          nome_fantasia?: string | null;
          cnpj: string;
          email?: string | null;
          telefone?: string | null;
          endereco?: string | null;
          ativo?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          razao_social?: string;
          nome_fantasia?: string | null;
          cnpj?: string;
          email?: string | null;
          telefone?: string | null;
          endereco?: string | null;
          ativo?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      form_field_options: {
        Row: {
          id: string;
          form_field_id: string;
          ordem: number;
          valor: string;
          rotulo: string;
          permite_texto_livre: boolean;
        };
        Insert: {
          id?: string;
          form_field_id: string;
          ordem: number;
          valor: string;
          rotulo: string;
          permite_texto_livre?: boolean;
        };
        Update: {
          id?: string;
          form_field_id?: string;
          ordem?: number;
          valor?: string;
          rotulo?: string;
          permite_texto_livre?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "form_field_options_form_field_id_fkey";
            columns: ["form_field_id"];
            isOneToOne: false;
            referencedRelation: "form_fields";
            referencedColumns: ["id"];
          },
        ];
      };
      form_fields: {
        Row: {
          id: string;
          form_section_id: string;
          form_version_id: string;
          ordem: number;
          chave: string;
          label: string;
          tipo: "texto" | "texto_longo" | "inteiro" | "decimal" | "moeda" | "percentual" | "data" | "email" | "telefone" | "cnpj" | "url" | "select" | "radio" | "checkbox" | "booleano" | "coordenadas" | "arquivo";
          obrigatorio: boolean;
          placeholder: string | null;
          ajuda: string | null;
          config: Json;
          condicional: Json | null;
          mapeia_projeto: string | null;
          largura: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          form_section_id: string;
          form_version_id: string;
          ordem: number;
          chave: string;
          label: string;
          tipo: "texto" | "texto_longo" | "inteiro" | "decimal" | "moeda" | "percentual" | "data" | "email" | "telefone" | "cnpj" | "url" | "select" | "radio" | "checkbox" | "booleano" | "coordenadas" | "arquivo";
          obrigatorio?: boolean;
          placeholder?: string | null;
          ajuda?: string | null;
          config?: Json;
          condicional?: Json | null;
          mapeia_projeto?: string | null;
          largura?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          form_section_id?: string;
          form_version_id?: string;
          ordem?: number;
          chave?: string;
          label?: string;
          tipo?: "texto" | "texto_longo" | "inteiro" | "decimal" | "moeda" | "percentual" | "data" | "email" | "telefone" | "cnpj" | "url" | "select" | "radio" | "checkbox" | "booleano" | "coordenadas" | "arquivo";
          obrigatorio?: boolean;
          placeholder?: string | null;
          ajuda?: string | null;
          config?: Json;
          condicional?: Json | null;
          mapeia_projeto?: string | null;
          largura?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_fields_form_section_id_fkey";
            columns: ["form_section_id"];
            isOneToOne: false;
            referencedRelation: "form_sections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_fields_secao_mesma_versao";
            columns: ["form_section_id","form_version_id"];
            isOneToOne: false;
            referencedRelation: "form_sections";
            referencedColumns: ["id","form_version_id"];
          },
        ];
      };
      form_sections: {
        Row: {
          id: string;
          form_version_id: string;
          ordem: number;
          titulo: string;
          descricao: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          form_version_id: string;
          ordem: number;
          titulo: string;
          descricao?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          form_version_id?: string;
          ordem?: number;
          titulo?: string;
          descricao?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_sections_form_version_id_fkey";
            columns: ["form_version_id"];
            isOneToOne: false;
            referencedRelation: "form_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      form_versions: {
        Row: {
          id: string;
          form_id: string;
          versao: number;
          status: "rascunho" | "publicada" | "arquivada";
          changelog: string | null;
          schema_snapshot: Json | null;
          publicada_em: string | null;
          publicada_por: string | null;
          created_at: string;
          created_by: string | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          form_id: string;
          versao: number;
          status?: "rascunho" | "publicada" | "arquivada";
          changelog?: string | null;
          schema_snapshot?: Json | null;
          publicada_em?: string | null;
          publicada_por?: string | null;
          created_at?: string;
          created_by?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: string;
          form_id?: string;
          versao?: number;
          status?: "rascunho" | "publicada" | "arquivada";
          changelog?: string | null;
          schema_snapshot?: Json | null;
          publicada_em?: string | null;
          publicada_por?: string | null;
          created_at?: string;
          created_by?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_versions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_versions_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_versions_publicada_por_fkey";
            columns: ["publicada_por"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      forms: {
        Row: {
          id: string;
          slug: string;
          nome: string;
          descricao: string | null;
          icone: string | null;
          fase_alvo: "planejamento" | "licitacao" | "execucao" | "concluido" | "paralisado" | "cancelado" | null;
          ordem: number;
          ativo: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          nome: string;
          descricao?: string | null;
          icone?: string | null;
          fase_alvo?: "planejamento" | "licitacao" | "execucao" | "concluido" | "paralisado" | "cancelado" | null;
          ordem?: number;
          ativo?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          nome?: string;
          descricao?: string | null;
          icone?: string | null;
          fase_alvo?: "planejamento" | "licitacao" | "execucao" | "concluido" | "paralisado" | "cancelado" | null;
          ordem?: number;
          ativo?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "forms_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      historico: {
        Row: {
          id: number;
          tabela: string;
          registro_id: string;
          acao: "insert" | "update" | "delete";
          campo: string | null;
          valor_antigo: string | null;
          valor_novo: string | null;
          usuario_id: string | null;
          ip: string | null;
          user_agent: string | null;
          created_at: string;
        };
        Insert: {
          id?: number;
          tabela: string;
          registro_id: string;
          acao: "insert" | "update" | "delete";
          campo?: string | null;
          valor_antigo?: string | null;
          valor_novo?: string | null;
          usuario_id?: string | null;
          ip?: string | null;
          user_agent?: string | null;
          created_at?: string;
        };
        Update: {
          id?: number;
          tabela?: string;
          registro_id?: string;
          acao?: "insert" | "update" | "delete";
          campo?: string | null;
          valor_antigo?: string | null;
          valor_novo?: string | null;
          usuario_id?: string | null;
          ip?: string | null;
          user_agent?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "historico_usuario_id_fkey";
            columns: ["usuario_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      links_publicos: {
        Row: {
          id: string;
          token: string;
          form_id: string;
          secretaria_id: string;
          descricao: string | null;
          ativo: boolean;
          expira_em: string | null;
          max_usos: number | null;
          usos: number;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          projeto_id: string | null;
        };
        Insert: {
          id?: string;
          token?: string;
          form_id: string;
          secretaria_id: string;
          descricao?: string | null;
          ativo?: boolean;
          expira_em?: string | null;
          max_usos?: number | null;
          usos?: number;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
          projeto_id?: string | null;
        };
        Update: {
          id?: string;
          token?: string;
          form_id?: string;
          secretaria_id?: string;
          descricao?: string | null;
          ativo?: boolean;
          expira_em?: string | null;
          max_usos?: number | null;
          usos?: number;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
          projeto_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "links_publicos_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "links_publicos_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "links_publicos_projeto_id_fkey";
            columns: ["projeto_id"];
            isOneToOne: false;
            referencedRelation: "projetos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "links_publicos_secretaria_id_fkey";
            columns: ["secretaria_id"];
            isOneToOne: false;
            referencedRelation: "secretarias";
            referencedColumns: ["id"];
          },
        ];
      };
      notificacoes: {
        Row: {
          id: string;
          usuario_id: string | null;
          tipo: "formulario_enviado" | "projeto_atrasado" | "projeto_sem_atualizacao" | "nova_versao" | "pendencia" | "risco_alto" | "geral";
          titulo: string;
          mensagem: string;
          link: string | null;
          entidade: string | null;
          entidade_id: string | null;
          lida: boolean;
          lida_em: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          usuario_id?: string | null;
          tipo: "formulario_enviado" | "projeto_atrasado" | "projeto_sem_atualizacao" | "nova_versao" | "pendencia" | "risco_alto" | "geral";
          titulo: string;
          mensagem: string;
          link?: string | null;
          entidade?: string | null;
          entidade_id?: string | null;
          lida?: boolean;
          lida_em?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          usuario_id?: string | null;
          tipo?: "formulario_enviado" | "projeto_atrasado" | "projeto_sem_atualizacao" | "nova_versao" | "pendencia" | "risco_alto" | "geral";
          titulo?: string;
          mensagem?: string;
          link?: string | null;
          entidade?: string | null;
          entidade_id?: string | null;
          lida?: boolean;
          lida_em?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notificacoes_usuario_id_fkey";
            columns: ["usuario_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      permissoes: {
        Row: {
          id: string;
          chave: string;
          modulo: string;
          descricao: string;
        };
        Insert: {
          id?: string;
          chave: string;
          modulo: string;
          descricao: string;
        };
        Update: {
          id?: string;
          chave?: string;
          modulo?: string;
          descricao?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          email: string;
          nome_completo: string;
          cargo: string | null;
          telefone: string | null;
          role: "admin" | "usuario";
          status: "ativo" | "bloqueado" | "pendente";
          secretaria_id: string | null;
          departamento_id: string | null;
          avatar_url: string | null;
          ultimo_login_em: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email: string;
          nome_completo?: string;
          cargo?: string | null;
          telefone?: string | null;
          role?: "admin" | "usuario";
          status?: "ativo" | "bloqueado" | "pendente";
          secretaria_id?: string | null;
          departamento_id?: string | null;
          avatar_url?: string | null;
          ultimo_login_em?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          nome_completo?: string;
          cargo?: string | null;
          telefone?: string | null;
          role?: "admin" | "usuario";
          status?: "ativo" | "bloqueado" | "pendente";
          secretaria_id?: string | null;
          departamento_id?: string | null;
          avatar_url?: string | null;
          ultimo_login_em?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_departamento_id_fkey";
            columns: ["departamento_id"];
            isOneToOne: false;
            referencedRelation: "departamentos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profiles_id_fkey";
            columns: ["id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profiles_secretaria_id_fkey";
            columns: ["secretaria_id"];
            isOneToOne: false;
            referencedRelation: "secretarias";
            referencedColumns: ["id"];
          },
        ];
      };
      projeto_eventos: {
        Row: {
          id: string;
          projeto_id: string;
          tipo: string;
          titulo: string;
          descricao: string | null;
          usuario_id: string | null;
          metadata: Json;
          ocorrido_em: string;
        };
        Insert: {
          id?: string;
          projeto_id: string;
          tipo: string;
          titulo: string;
          descricao?: string | null;
          usuario_id?: string | null;
          metadata?: Json;
          ocorrido_em?: string;
        };
        Update: {
          id?: string;
          projeto_id?: string;
          tipo?: string;
          titulo?: string;
          descricao?: string | null;
          usuario_id?: string | null;
          metadata?: Json;
          ocorrido_em?: string;
        };
        Relationships: [
          {
            foreignKeyName: "projeto_eventos_projeto_id_fkey";
            columns: ["projeto_id"];
            isOneToOne: false;
            referencedRelation: "projetos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projeto_eventos_usuario_id_fkey";
            columns: ["usuario_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      projetos: {
        Row: {
          id: string;
          codigo: string;
          nome: string;
          objetivo: string | null;
          secretaria_id: string | null;
          departamento_id: string | null;
          empresa_id: string | null;
          bairro_id: string | null;
          responsavel_id: string | null;
          endereco: string | null;
          latitude: number | null;
          longitude: number | null;
          area_tematica: string | null;
          estruturante: boolean;
          prioridade: "muito_alta" | "alta" | "media" | "baixa" | null;
          fase: "planejamento" | "licitacao" | "execucao" | "concluido" | "paralisado" | "cancelado";
          risco: "nenhum" | "baixo" | "medio" | "alto";
          situacao_cronograma: "adiantado" | "no_prazo" | "pequeno_atraso" | "atraso_significativo" | null;
          percentual_desenvolvimento: number | null;
          percentual_fisico: number | null;
          percentual_financeiro: number | null;
          valor_estimado: number | null;
          valor_orcado: number | null;
          valor_contratado: number | null;
          valor_executado: number | null;
          valor_aditivos: number | null;
          data_inicio: string | null;
          data_prevista_conclusao: string | null;
          data_conclusao: string | null;
          dias_atraso: number;
          ultima_atualizacao: string;
          ativo: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          codigo?: string;
          nome: string;
          objetivo?: string | null;
          secretaria_id?: string | null;
          departamento_id?: string | null;
          empresa_id?: string | null;
          bairro_id?: string | null;
          responsavel_id?: string | null;
          endereco?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          area_tematica?: string | null;
          estruturante?: boolean;
          prioridade?: "muito_alta" | "alta" | "media" | "baixa" | null;
          fase?: "planejamento" | "licitacao" | "execucao" | "concluido" | "paralisado" | "cancelado";
          risco?: "nenhum" | "baixo" | "medio" | "alto";
          situacao_cronograma?: "adiantado" | "no_prazo" | "pequeno_atraso" | "atraso_significativo" | null;
          percentual_desenvolvimento?: number | null;
          percentual_fisico?: number | null;
          percentual_financeiro?: number | null;
          valor_estimado?: number | null;
          valor_orcado?: number | null;
          valor_contratado?: number | null;
          valor_executado?: number | null;
          valor_aditivos?: number | null;
          data_inicio?: string | null;
          data_prevista_conclusao?: string | null;
          data_conclusao?: string | null;
          dias_atraso?: number;
          ultima_atualizacao?: string;
          ativo?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          codigo?: string;
          nome?: string;
          objetivo?: string | null;
          secretaria_id?: string | null;
          departamento_id?: string | null;
          empresa_id?: string | null;
          bairro_id?: string | null;
          responsavel_id?: string | null;
          endereco?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          area_tematica?: string | null;
          estruturante?: boolean;
          prioridade?: "muito_alta" | "alta" | "media" | "baixa" | null;
          fase?: "planejamento" | "licitacao" | "execucao" | "concluido" | "paralisado" | "cancelado";
          risco?: "nenhum" | "baixo" | "medio" | "alto";
          situacao_cronograma?: "adiantado" | "no_prazo" | "pequeno_atraso" | "atraso_significativo" | null;
          percentual_desenvolvimento?: number | null;
          percentual_fisico?: number | null;
          percentual_financeiro?: number | null;
          valor_estimado?: number | null;
          valor_orcado?: number | null;
          valor_contratado?: number | null;
          valor_executado?: number | null;
          valor_aditivos?: number | null;
          data_inicio?: string | null;
          data_prevista_conclusao?: string | null;
          data_conclusao?: string | null;
          dias_atraso?: number;
          ultima_atualizacao?: string;
          ativo?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "projetos_bairro_id_fkey";
            columns: ["bairro_id"];
            isOneToOne: false;
            referencedRelation: "bairros";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projetos_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projetos_departamento_id_fkey";
            columns: ["departamento_id"];
            isOneToOne: false;
            referencedRelation: "departamentos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projetos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projetos_responsavel_id_fkey";
            columns: ["responsavel_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projetos_secretaria_id_fkey";
            columns: ["secretaria_id"];
            isOneToOne: false;
            referencedRelation: "secretarias";
            referencedColumns: ["id"];
          },
        ];
      };
      role_permissoes: {
        Row: {
          role: "admin" | "usuario";
          permissao_id: string;
        };
        Insert: {
          role: "admin" | "usuario";
          permissao_id: string;
        };
        Update: {
          role?: "admin" | "usuario";
          permissao_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "role_permissoes_permissao_id_fkey";
            columns: ["permissao_id"];
            isOneToOne: false;
            referencedRelation: "permissoes";
            referencedColumns: ["id"];
          },
        ];
      };
      secretarias: {
        Row: {
          id: string;
          nome: string;
          sigla: string;
          slug: string | null;
          descricao: string | null;
          responsavel: string | null;
          email: string | null;
          telefone: string | null;
          ativo: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          nome: string;
          sigla: string;
          descricao?: string | null;
          responsavel?: string | null;
          email?: string | null;
          telefone?: string | null;
          ativo?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          nome?: string;
          sigla?: string;
          descricao?: string | null;
          responsavel?: string | null;
          email?: string | null;
          telefone?: string | null;
          ativo?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      submission_answers: {
        Row: {
          id: string;
          submission_id: string;
          form_field_id: string | null;
          chave: string;
          tipo: "texto" | "texto_longo" | "inteiro" | "decimal" | "moeda" | "percentual" | "data" | "email" | "telefone" | "cnpj" | "url" | "select" | "radio" | "checkbox" | "booleano" | "coordenadas" | "arquivo";
          valor_texto: string | null;
          valor_numero: number | null;
          valor_data: string | null;
          valor_bool: boolean | null;
          valor_json: Json | null;
        };
        Insert: {
          id?: string;
          submission_id: string;
          form_field_id?: string | null;
          chave: string;
          tipo: "texto" | "texto_longo" | "inteiro" | "decimal" | "moeda" | "percentual" | "data" | "email" | "telefone" | "cnpj" | "url" | "select" | "radio" | "checkbox" | "booleano" | "coordenadas" | "arquivo";
          valor_texto?: string | null;
          valor_numero?: number | null;
          valor_data?: string | null;
          valor_bool?: boolean | null;
          valor_json?: Json | null;
        };
        Update: {
          id?: string;
          submission_id?: string;
          form_field_id?: string | null;
          chave?: string;
          tipo?: "texto" | "texto_longo" | "inteiro" | "decimal" | "moeda" | "percentual" | "data" | "email" | "telefone" | "cnpj" | "url" | "select" | "radio" | "checkbox" | "booleano" | "coordenadas" | "arquivo";
          valor_texto?: string | null;
          valor_numero?: number | null;
          valor_data?: string | null;
          valor_bool?: boolean | null;
          valor_json?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "submission_answers_form_field_id_fkey";
            columns: ["form_field_id"];
            isOneToOne: false;
            referencedRelation: "form_fields";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submission_answers_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      submissions: {
        Row: {
          id: string;
          protocolo: string;
          form_id: string;
          form_version_id: string;
          projeto_id: string | null;
          status: "rascunho" | "enviado" | "em_analise" | "aprovado" | "devolvido";
          dados: Json;
          secretaria_id: string | null;
          empresa_id: string | null;
          bairro_id: string | null;
          percentual_preenchimento: number;
          observacoes_admin: string | null;
          motivo_devolucao: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          submitted_at: string | null;
          link_publico_id: string | null;
          preenchido_por_nome: string | null;
          preenchido_por_email: string | null;
        };
        Insert: {
          id?: string;
          protocolo?: string;
          form_id: string;
          form_version_id: string;
          projeto_id?: string | null;
          status?: "rascunho" | "enviado" | "em_analise" | "aprovado" | "devolvido";
          dados?: Json;
          secretaria_id?: string | null;
          empresa_id?: string | null;
          bairro_id?: string | null;
          percentual_preenchimento?: number;
          observacoes_admin?: string | null;
          motivo_devolucao?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
          submitted_at?: string | null;
          link_publico_id?: string | null;
          preenchido_por_nome?: string | null;
          preenchido_por_email?: string | null;
        };
        Update: {
          id?: string;
          protocolo?: string;
          form_id?: string;
          form_version_id?: string;
          projeto_id?: string | null;
          status?: "rascunho" | "enviado" | "em_analise" | "aprovado" | "devolvido";
          dados?: Json;
          secretaria_id?: string | null;
          empresa_id?: string | null;
          bairro_id?: string | null;
          percentual_preenchimento?: number;
          observacoes_admin?: string | null;
          motivo_devolucao?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
          submitted_at?: string | null;
          link_publico_id?: string | null;
          preenchido_por_nome?: string | null;
          preenchido_por_email?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "submissions_bairro_id_fkey";
            columns: ["bairro_id"];
            isOneToOne: false;
            referencedRelation: "bairros";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_form_version_id_fkey";
            columns: ["form_version_id"];
            isOneToOne: false;
            referencedRelation: "form_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_link_publico_id_fkey";
            columns: ["link_publico_id"];
            isOneToOne: false;
            referencedRelation: "links_publicos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_projeto_id_fkey";
            columns: ["projeto_id"];
            isOneToOne: false;
            referencedRelation: "projetos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_secretaria_id_fkey";
            columns: ["secretaria_id"];
            isOneToOne: false;
            referencedRelation: "secretarias";
            referencedColumns: ["id"];
          },
        ];
      };
      usuario_permissoes: {
        Row: {
          usuario_id: string;
          permissao_id: string;
          concedida: boolean;
          concedida_em: string;
          concedida_por: string | null;
        };
        Insert: {
          usuario_id: string;
          permissao_id: string;
          concedida?: boolean;
          concedida_em?: string;
          concedida_por?: string | null;
        };
        Update: {
          usuario_id?: string;
          permissao_id?: string;
          concedida?: boolean;
          concedida_em?: string;
          concedida_por?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "usuario_permissoes_concedida_por_fkey";
            columns: ["concedida_por"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "usuario_permissoes_permissao_id_fkey";
            columns: ["permissao_id"];
            isOneToOne: false;
            referencedRelation: "permissoes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "usuario_permissoes_usuario_id_fkey";
            columns: ["usuario_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      vw_coletas_abertas: {
        Row: {
          id: string | null;
          form_id: string | null;
          nome: string | null;
          abre_em: string | null;
          fecha_em: string | null;
          dias_restantes: number | null;
          form_nome: string | null;
          form_slug: string | null;
          fase_alvo: "planejamento" | "licitacao" | "execucao" | "concluido" | "paralisado" | "cancelado" | null;
        };
        Relationships: [];
      };
      vw_dashboard_resumo: {
        Row: {
          total_submissoes: number | null;
          total_rascunhos: number | null;
          total_projetos: number | null;
          em_planejamento: number | null;
          em_licitacao: number | null;
          em_execucao: number | null;
          concluidos: number | null;
          paralisados: number | null;
          atrasados: number | null;
          risco_alto: number | null;
          sem_atualizacao: number | null;
          total_secretarias_ativas: number | null;
          total_empresas_ativas: number | null;
          valor_total_estimado: number | null;
          valor_total_contratado: number | null;
          valor_total_executado: number | null;
          media_execucao_fisica: number | null;
          media_execucao_financeira: number | null;
          media_preenchimento: number | null;
        };
        Relationships: [];
      };
      vw_evolucao_mensal: {
        Row: {
          mes: string | null;
          competencia: string | null;
          projetos_criados: number | null;
          submissoes_enviadas: number | null;
        };
        Relationships: [];
      };
      vw_projetos_listagem: {
        Row: {
          id: string | null;
          codigo: string | null;
          nome: string | null;
          objetivo: string | null;
          fase: "planejamento" | "licitacao" | "execucao" | "concluido" | "paralisado" | "cancelado" | null;
          risco: "nenhum" | "baixo" | "medio" | "alto" | null;
          prioridade: "muito_alta" | "alta" | "media" | "baixa" | null;
          situacao_cronograma: "adiantado" | "no_prazo" | "pequeno_atraso" | "atraso_significativo" | null;
          estruturante: boolean | null;
          area_tematica: string | null;
          endereco: string | null;
          latitude: number | null;
          longitude: number | null;
          percentual_desenvolvimento: number | null;
          percentual_fisico: number | null;
          percentual_financeiro: number | null;
          valor_estimado: number | null;
          valor_orcado: number | null;
          valor_contratado: number | null;
          valor_executado: number | null;
          dias_atraso: number | null;
          data_inicio: string | null;
          data_prevista_conclusao: string | null;
          ultima_atualizacao: string | null;
          created_at: string | null;
          ano: number | null;
          secretaria_id: string | null;
          secretaria_nome: string | null;
          secretaria_sigla: string | null;
          empresa_id: string | null;
          empresa_nome: string | null;
          empresa_cnpj: string | null;
          bairro_id: string | null;
          bairro_nome: string | null;
          responsavel_id: string | null;
          responsavel_nome: string | null;
          atrasado: boolean | null;
          sem_atualizacao: boolean | null;
          total_arquivos: number | null;
          total_comentarios: number | null;
        };
        Relationships: [];
      };
      vw_projetos_mapa: {
        Row: {
          id: string | null;
          codigo: string | null;
          nome: string | null;
          latitude: number | null;
          longitude: number | null;
          fase: "planejamento" | "licitacao" | "execucao" | "concluido" | "paralisado" | "cancelado" | null;
          risco: "nenhum" | "baixo" | "medio" | "alto" | null;
          percentual: number | null;
          ultima_atualizacao: string | null;
          secretaria_sigla: string | null;
          secretaria_nome: string | null;
        };
        Relationships: [];
      };
      vw_projetos_por_bairro: {
        Row: {
          bairro_id: string | null;
          bairro: string | null;
          total: number | null;
          atrasados: number | null;
        };
        Relationships: [];
      };
      vw_projetos_por_fase: {
        Row: {
          fase: "planejamento" | "licitacao" | "execucao" | "concluido" | "paralisado" | "cancelado" | null;
          total: number | null;
        };
        Relationships: [];
      };
      vw_projetos_por_risco: {
        Row: {
          risco: "nenhum" | "baixo" | "medio" | "alto" | null;
          total: number | null;
        };
        Relationships: [];
      };
      vw_projetos_por_secretaria: {
        Row: {
          secretaria_id: string | null;
          secretaria: string | null;
          sigla: string | null;
          total: number | null;
          planejamento: number | null;
          licitacao: number | null;
          execucao: number | null;
          concluido: number | null;
          atrasados: number | null;
          valor_contratado: number | null;
          media_fisico: number | null;
        };
        Relationships: [];
      };
      vw_ranking_empresas: {
        Row: {
          id: string | null;
          razao_social: string | null;
          cnpj: string | null;
          total_obras: number | null;
          valor_total: number | null;
          media_execucao: number | null;
          obras_atrasadas: number | null;
        };
        Relationships: [];
      };
      vw_ranking_secretarias: {
        Row: {
          id: string | null;
          nome: string | null;
          sigla: string | null;
          total_projetos: number | null;
          valor_total: number | null;
          media_execucao: number | null;
          atrasados: number | null;
          taxa_conclusao: number | null;
        };
        Relationships: [];
      };
      vw_submissoes_listagem: {
        Row: {
          id: string | null;
          protocolo: string | null;
          status: "rascunho" | "enviado" | "em_analise" | "aprovado" | "devolvido" | null;
          percentual_preenchimento: number | null;
          created_at: string | null;
          updated_at: string | null;
          submitted_at: string | null;
          created_by: string | null;
          form_id: string | null;
          form_nome: string | null;
          form_slug: string | null;
          form_versao: number | null;
          projeto_id: string | null;
          projeto_codigo: string | null;
          projeto_nome: string | null;
          secretaria_nome: string | null;
          secretaria_sigla: string | null;
          autor_nome: string | null;
          autor_email: string | null;
          link_publico_id: string | null;
          anonima: boolean | null;
          motivo_devolucao: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      aprovar_submissao: {
        Args: {
          p_submission_id: string;
        };
        Returns: undefined;
      };
      coleta_aberta: {
        Args: {
          p_form_id: string;
        };
        Returns: boolean;
      };
      current_role_smgo: {
        Args: Record<string, never>;
        Returns: "admin" | "usuario";
      };
      current_secretaria: {
        Args: Record<string, never>;
        Returns: string;
      };
      devolver_submissao: {
        Args: {
          p_submission_id: string;
          p_motivo: string;
        };
        Returns: undefined;
      };
      dias_sem_atualizacao_limite: {
        Args: Record<string, never>;
        Returns: number;
      };
      enviar_submissao_publica: {
        Args: {
          p_token: string;
          p_dados: Json;
          p_nome: string;
          p_email: string;
          p_bairro_id?: string;
          p_empresa_id?: string;
        };
        Returns: Json;
      };
      has_permission: {
        Args: {
          chave_permissao: string;
        };
        Returns: boolean;
      };
      is_admin: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      is_ativo: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      is_valid_cnpj: {
        Args: {
          doc: string;
        };
        Returns: boolean;
      };
      link_publico_valido: {
        Args: {
          p_token: string;
        };
        Returns: boolean;
      };
      montar_schema_snapshot: {
        Args: {
          p_form_version_id: string;
        };
        Returns: Json;
      };
      mudar_situacao_projeto: {
        Args: {
          p_projeto_id: string;
          p_situacao: "planejamento" | "licitacao" | "execucao" | "concluido" | "paralisado" | "cancelado";
          p_data: string;
          p_motivo: string;
        };
        Returns: undefined;
      };
      normalize_text: {
        Args: {
          input: string;
        };
        Returns: string;
      };
      obter_formulario_publico: {
        Args: {
          p_token: string;
        };
        Returns: Json;
      };
      prefill_informacoes_gerais: {
        Args: {
          p_projeto_id: string;
        };
        Returns: Json;
      };
      publicar_versao_formulario: {
        Args: {
          p_form_version_id: string;
          p_changelog?: string;
        };
        Returns: string;
      };
      registrar_auditoria: {
        Args: {
          p_acao: "login" | "logout" | "criacao" | "alteracao" | "exclusao" | "download" | "exportacao" | "upload" | "publicacao";
          p_entidade?: string;
          p_entidade_id?: string;
          p_descricao?: string;
          p_metadata?: Json;
        };
        Returns: undefined;
      };
      request_ip: {
        Args: Record<string, never>;
        Returns: string;
      };
      request_user_agent: {
        Args: Record<string, never>;
        Returns: string;
      };
      slugify: {
        Args: {
          input: string;
        };
        Returns: string;
      };
      storage_submission_owner: {
        Args: {
          caminho: string;
        };
        Returns: string;
      };
      try_bool: {
        Args: {
          v: string;
        };
        Returns: boolean;
      };
      try_date: {
        Args: {
          v: string;
        };
        Returns: string;
      };
      try_numeric: {
        Args: {
          v: string;
        };
        Returns: number;
      };
      valor_preenchido: {
        Args: {
          v: Json;
        };
        Returns: boolean;
      };
    };
    Enums: {
      audit_action: "login" | "logout" | "criacao" | "alteracao" | "exclusao" | "download" | "exportacao" | "upload" | "publicacao";
      field_type: "texto" | "texto_longo" | "inteiro" | "decimal" | "moeda" | "percentual" | "data" | "email" | "telefone" | "cnpj" | "url" | "select" | "radio" | "checkbox" | "booleano" | "coordenadas" | "arquivo";
      form_version_status: "rascunho" | "publicada" | "arquivada";
      historico_acao: "insert" | "update" | "delete";
      nivel_risco: "nenhum" | "baixo" | "medio" | "alto";
      notificacao_tipo: "formulario_enviado" | "projeto_atrasado" | "projeto_sem_atualizacao" | "nova_versao" | "pendencia" | "risco_alto" | "geral";
      prioridade: "muito_alta" | "alta" | "media" | "baixa";
      projeto_fase: "planejamento" | "licitacao" | "execucao" | "concluido" | "paralisado" | "cancelado";
      situacao_cronograma: "adiantado" | "no_prazo" | "pequeno_atraso" | "atraso_significativo";
      submission_status: "rascunho" | "enviado" | "em_analise" | "aprovado" | "devolvido";
      user_role: "admin" | "usuario";
      user_status: "ativo" | "bloqueado" | "pendente";
    };
    CompositeTypes: Record<string, never>;
  };
};

type PublicSchema = Database['public'];

export type Tables<T extends keyof PublicSchema['Tables']> = PublicSchema['Tables'][T]['Row'];
export type TablesInsert<T extends keyof PublicSchema['Tables']> = PublicSchema['Tables'][T]['Insert'];
export type TablesUpdate<T extends keyof PublicSchema['Tables']> = PublicSchema['Tables'][T]['Update'];
export type ViewRow<T extends keyof PublicSchema['Views']> = PublicSchema['Views'][T]['Row'];
export type Enums<T extends keyof PublicSchema['Enums']> = PublicSchema['Enums'][T];
