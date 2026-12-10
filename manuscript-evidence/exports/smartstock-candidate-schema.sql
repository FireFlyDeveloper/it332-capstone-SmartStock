--
-- PostgreSQL database dump
--

\restrict SxhQUcybHtfEGIAhlqhoHb6qN0RaXMJmc4EbKu9aiLqoMwlhsqhL5k5RV6fJVpE

-- Dumped from database version 16.15
-- Dumped by pg_dump version 16.15

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: workbook_import; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA workbook_import;


--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: record_inventory_policy_history(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.record_inventory_policy_history() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  changed_stock BOOLEAN;
  changed_threshold BOOLEAN;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO inventory_policy_history
      (product_id, event_type, stock_before, stock_after, threshold_before, threshold_after)
    VALUES (NEW.id, 'baseline', NULL, NEW.stock, NULL, NEW.threshold);
    RETURN NEW;
  END IF;

  changed_stock := OLD.stock IS DISTINCT FROM NEW.stock;
  changed_threshold := OLD.threshold IS DISTINCT FROM NEW.threshold;
  IF NOT changed_stock AND NOT changed_threshold THEN
    RETURN NEW;
  END IF;

  INSERT INTO inventory_policy_history
    (product_id, event_type, stock_before, stock_after, threshold_before, threshold_after)
  VALUES (
    NEW.id,
    CASE WHEN changed_stock AND changed_threshold THEN 'stock_and_threshold_changed'
         WHEN changed_stock THEN 'stock_changed'
         ELSE 'threshold_changed' END,
    OLD.stock, NEW.stock, OLD.threshold, NEW.threshold
  );
  RETURN NEW;
END;
$$;


--
-- Name: trg_set_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trg_set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: ai_forecasts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_forecasts (
    id character varying(64) NOT NULL,
    product_id character varying(64) NOT NULL,
    branch_id uuid,
    period_start date NOT NULL,
    period_end date NOT NULL,
    predicted_qty numeric(12,2) NOT NULL,
    confidence numeric(4,3) NOT NULL,
    model character varying(64) NOT NULL,
    generated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ai_forecasts_check CHECK ((period_end >= period_start)),
    CONSTRAINT ai_forecasts_confidence_check CHECK (((confidence >= (0)::numeric) AND (confidence <= (1)::numeric)))
);


--
-- Name: analytics_snapshots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.analytics_snapshots (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    snapshot_type character varying(32) NOT NULL,
    period_start date NOT NULL,
    period_end date NOT NULL,
    branch_id uuid,
    payload jsonb NOT NULL,
    generated_at timestamp with time zone DEFAULT now() NOT NULL,
    generated_by character varying(64) DEFAULT 'system'::character varying NOT NULL
);


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id bigint NOT NULL,
    actor_id uuid,
    actor_label character varying(120),
    entity_type character varying(64) NOT NULL,
    entity_id uuid,
    action character varying(32) NOT NULL,
    changes jsonb,
    ip_address inet,
    user_agent text,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: audit_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.audit_logs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: audit_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.audit_logs_id_seq OWNED BY public.audit_logs.id;


--
-- Name: branch_stock; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.branch_stock (
    branch_id uuid NOT NULL,
    product_id character varying(64) NOT NULL,
    quantity integer DEFAULT 0 NOT NULL,
    reserved integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT branch_stock_quantity_check CHECK ((quantity >= 0)),
    CONSTRAINT branch_stock_reserved_check CHECK ((reserved >= 0))
);


--
-- Name: branches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.branches (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(16) NOT NULL,
    name character varying(120) NOT NULL,
    address text,
    city character varying(80),
    province character varying(80),
    phone character varying(32),
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(80) NOT NULL,
    description text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: client_feedback; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.client_feedback (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    review_type character varying(24) NOT NULL,
    sprint_id uuid,
    reviewer_name character varying(120) NOT NULL,
    reviewer_role character varying(80),
    rating integer,
    summary character varying(200) NOT NULL,
    details text,
    status character varying(16) DEFAULT 'open'::character varying NOT NULL,
    resolved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT client_feedback_rating_check CHECK (((rating >= 1) AND (rating <= 5))),
    CONSTRAINT client_feedback_review_type_check CHECK (((review_type)::text = ANY ((ARRAY['sprint_review'::character varying, 'uat'::character varying, 'general'::character varying, 'bug_report'::character varying])::text[]))),
    CONSTRAINT client_feedback_status_check CHECK (((status)::text = ANY ((ARRAY['open'::character varying, 'acknowledged'::character varying, 'in_progress'::character varying, 'resolved'::character varying, 'wont_fix'::character varying])::text[])))
);


--
-- Name: customers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(32) NOT NULL,
    name character varying(160) NOT NULL,
    contact_person character varying(120),
    phone character varying(32),
    email character varying(160),
    address text,
    city character varying(80),
    province character varying(80),
    customer_type character varying(24) DEFAULT 'walk_in'::character varying NOT NULL,
    credit_limit numeric(12,2) DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    deleted_at timestamp with time zone,
    CONSTRAINT customers_customer_type_check CHECK (((customer_type)::text = ANY ((ARRAY['walk_in'::character varying, 'contractor'::character varying, 'dealer'::character varying, 'corporate'::character varying])::text[])))
);


--
-- Name: deliveries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deliveries (
    id character varying(64) NOT NULL,
    order_id character varying(64),
    driver_id uuid,
    driver character varying(160),
    truck_number character varying(32),
    vehicle_plate character varying(32),
    destination text,
    location text,
    current_step integer DEFAULT 0 NOT NULL,
    current_location jsonb DEFAULT '{"x": 0, "y": 0}'::jsonb,
    traffic_level character varying(16) DEFAULT 'low'::character varying NOT NULL,
    predicted_delay boolean DEFAULT false NOT NULL,
    route_efficiency_score numeric(5,2) DEFAULT 0 NOT NULL,
    status character varying(24) DEFAULT 'pending'::character varying NOT NULL,
    scheduled_at timestamp with time zone,
    picked_up_at timestamp with time zone,
    delivered_at timestamp with time zone,
    delivery_address text,
    recipient_name character varying(160),
    recipient_phone character varying(32),
    signature_url text,
    failure_reason text,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    CONSTRAINT deliveries_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'scheduled'::character varying, 'assigned'::character varying, 'picked_up'::character varying, 'in_transit'::character varying, 'arrived'::character varying, 'delivered'::character varying, 'failed'::character varying, 'returned'::character varying])::text[])))
);


--
-- Name: delivery_routes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.delivery_routes (
    id character varying(64) NOT NULL,
    delivery_id character varying(64) NOT NULL,
    sequence integer NOT NULL,
    latitude numeric(9,6),
    longitude numeric(9,6),
    label character varying(160),
    eta_at timestamp with time zone,
    visited_at timestamp with time zone
);


--
-- Name: delivery_status_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.delivery_status_history (
    id bigint NOT NULL,
    delivery_id character varying(64) NOT NULL,
    from_status character varying(24),
    to_status character varying(24) NOT NULL,
    changed_by uuid,
    notes text,
    changed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: delivery_status_history_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.delivery_status_history_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: delivery_status_history_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.delivery_status_history_id_seq OWNED BY public.delivery_status_history.id;


--
-- Name: deployments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deployments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    environment character varying(16) NOT NULL,
    version_tag character varying(64) NOT NULL,
    commit_sha character varying(40),
    branch character varying(80),
    deployed_by uuid,
    status character varying(16) DEFAULT 'in_progress'::character varying NOT NULL,
    notes text,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    finished_at timestamp with time zone,
    rollback_of uuid,
    CONSTRAINT deployments_environment_check CHECK (((environment)::text = ANY ((ARRAY['staging'::character varying, 'production'::character varying])::text[]))),
    CONSTRAINT deployments_status_check CHECK (((status)::text = ANY ((ARRAY['in_progress'::character varying, 'success'::character varying, 'failed'::character varying, 'rolled_back'::character varying])::text[])))
);


--
-- Name: development_phases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.development_phases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(40) NOT NULL,
    description text,
    sort_order integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT development_phases_name_check CHECK (((name)::text = ANY ((ARRAY['planning'::character varying, 'design'::character varying, 'development'::character varying, 'testing'::character varying, 'deployment'::character varying, 'review'::character varying])::text[])))
);


--
-- Name: inventory_classifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_classifications (
    id character varying(64) NOT NULL,
    product_id character varying(64) NOT NULL,
    branch_id uuid,
    classification character varying(16) NOT NULL,
    movement_count integer DEFAULT 0 NOT NULL,
    turnover_ratio numeric(8,3),
    classified_at timestamp with time zone DEFAULT now() NOT NULL,
    model character varying(64) NOT NULL,
    CONSTRAINT inventory_classifications_classification_check CHECK (((classification)::text = ANY ((ARRAY['fast'::character varying, 'medium'::character varying, 'slow'::character varying, 'dead'::character varying])::text[])))
);


--
-- Name: inventory_policy_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_policy_history (
    id bigint NOT NULL,
    product_id character varying(64) NOT NULL,
    recorded_at timestamp with time zone DEFAULT now() NOT NULL,
    event_type character varying(40) NOT NULL,
    stock_before integer,
    stock_after integer NOT NULL,
    threshold_before integer,
    threshold_after integer NOT NULL,
    is_simulated boolean DEFAULT false NOT NULL,
    simulation_key character varying(160),
    CONSTRAINT inventory_policy_history_event_type_check CHECK (((event_type)::text = ANY ((ARRAY['baseline'::character varying, 'stock_changed'::character varying, 'threshold_changed'::character varying, 'stock_and_threshold_changed'::character varying])::text[])))
);


--
-- Name: inventory_policy_history_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.inventory_policy_history_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: inventory_policy_history_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.inventory_policy_history_id_seq OWNED BY public.inventory_policy_history.id;


--
-- Name: materials; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.materials (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    category_id uuid NOT NULL,
    code character varying(64) NOT NULL,
    name character varying(160) NOT NULL,
    description text,
    unit character varying(16) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    category character varying(32) NOT NULL,
    severity character varying(16) DEFAULT 'info'::character varying NOT NULL,
    title character varying(200) NOT NULL,
    body text,
    payload jsonb,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notifications_category_check CHECK (((category)::text = ANY ((ARRAY['low_stock'::character varying, 'order'::character varying, 'delivery'::character varying, 'forecast'::character varying, 'system'::character varying])::text[]))),
    CONSTRAINT notifications_severity_check CHECK (((severity)::text = ANY ((ARRAY['info'::character varying, 'warning'::character varying, 'critical'::character varying])::text[])))
);


--
-- Name: order_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_items (
    id character varying(64) NOT NULL,
    order_id character varying(64) NOT NULL,
    product_id character varying(64) NOT NULL,
    name character varying(200),
    quantity numeric NOT NULL,
    unit_price numeric NOT NULL,
    line_total numeric NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT order_items_line_total_check CHECK ((line_total >= (0)::numeric)),
    CONSTRAINT order_items_quantity_check CHECK ((quantity > (0)::numeric)),
    CONSTRAINT order_items_unit_price_check CHECK ((unit_price >= (0)::numeric))
);


--
-- Name: orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.orders (
    id character varying(64) NOT NULL,
    order_no character varying(32) NOT NULL,
    customer_id uuid,
    branch_id uuid,
    customer_name character varying(160),
    customer_phone character varying(64),
    delivery_address text,
    delivery_date date,
    status character varying(24) DEFAULT 'draft'::character varying NOT NULL,
    order_status character varying(24) DEFAULT 'processing'::character varying NOT NULL,
    subtotal numeric DEFAULT 0 NOT NULL,
    total_amount numeric DEFAULT 0 NOT NULL,
    paid_amount numeric DEFAULT 0 NOT NULL,
    payment_status character varying(24) DEFAULT 'unpaid'::character varying NOT NULL,
    refunded_amount numeric DEFAULT 0 NOT NULL,
    refund_reason text,
    refund_type character varying(16),
    items jsonb DEFAULT '[]'::jsonb,
    order_date timestamp with time zone DEFAULT now() NOT NULL,
    required_date timestamp with time zone,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by character varying(160),
    deleted_at timestamp with time zone,
    is_simulated boolean DEFAULT false NOT NULL
);


--
-- Name: product_suppliers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_suppliers (
    product_id character varying(64) NOT NULL,
    supplier_id uuid NOT NULL,
    supplier_sku character varying(64),
    lead_time_days integer DEFAULT 0 NOT NULL,
    is_preferred boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.products (
    id character varying(64) NOT NULL,
    sku character varying(64) NOT NULL,
    material_id uuid,
    category character varying(32) DEFAULT 'glass'::character varying,
    name character varying(200) NOT NULL,
    description text,
    unit_price numeric(12,2) DEFAULT 0 NOT NULL,
    cost_price numeric(12,2) DEFAULT 0 NOT NULL,
    unit character varying(16) NOT NULL,
    stock integer DEFAULT 0 NOT NULL,
    threshold integer DEFAULT 0 NOT NULL,
    min_stock integer DEFAULT 0 NOT NULL,
    status character varying(20) DEFAULT 'active'::character varying NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT products_cost_price_check CHECK ((cost_price >= (0)::numeric)),
    CONSTRAINT products_min_stock_check CHECK ((min_stock >= 0)),
    CONSTRAINT products_stock_check CHECK ((stock >= 0)),
    CONSTRAINT products_threshold_check CHECK ((threshold >= 0)),
    CONSTRAINT products_unit_price_check CHECK ((unit_price >= (0)::numeric))
);


--
-- Name: public_portal_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.public_portal_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    token_hash text NOT NULL,
    scope character varying(32) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: sprint_standups; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sprint_standups (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sprint_id uuid NOT NULL,
    standup_date date NOT NULL,
    author_id uuid NOT NULL,
    yesterday text NOT NULL,
    today text NOT NULL,
    blockers text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: sprint_tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sprint_tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sprint_id uuid NOT NULL,
    phase_id uuid NOT NULL,
    title character varying(200) NOT NULL,
    description text,
    assignee_id uuid,
    story_points integer DEFAULT 0 NOT NULL,
    status character varying(16) DEFAULT 'todo'::character varying NOT NULL,
    priority character varying(16) DEFAULT 'medium'::character varying NOT NULL,
    github_issue_url text,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    CONSTRAINT sprint_tasks_priority_check CHECK (((priority)::text = ANY ((ARRAY['low'::character varying, 'medium'::character varying, 'high'::character varying, 'critical'::character varying])::text[]))),
    CONSTRAINT sprint_tasks_status_check CHECK (((status)::text = ANY ((ARRAY['todo'::character varying, 'in_progress'::character varying, 'in_review'::character varying, 'done'::character varying, 'blocked'::character varying])::text[]))),
    CONSTRAINT sprint_tasks_story_points_check CHECK ((story_points >= 0))
);


--
-- Name: sprints; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sprints (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(80) NOT NULL,
    goal text,
    start_date date NOT NULL,
    end_date date NOT NULL,
    status character varying(16) DEFAULT 'planned'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT sprints_check CHECK ((end_date >= start_date)),
    CONSTRAINT sprints_status_check CHECK (((status)::text = ANY ((ARRAY['planned'::character varying, 'active'::character varying, 'completed'::character varying, 'cancelled'::character varying])::text[])))
);


--
-- Name: stock_movements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_movements (
    id character varying(64) NOT NULL,
    branch_id uuid,
    product_id character varying(64) NOT NULL,
    movement_type character varying(20) DEFAULT 'in'::character varying NOT NULL,
    type character varying(20) DEFAULT 'inbound'::character varying NOT NULL,
    quantity integer NOT NULL,
    reference_no character varying(64),
    supplier_id uuid,
    supplier character varying(160),
    notes text,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by character varying(160),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    unit_cost numeric(12,2),
    is_simulated boolean DEFAULT false NOT NULL,
    CONSTRAINT stock_movements_movement_type_check CHECK (((movement_type)::text = ANY ((ARRAY['in'::character varying, 'out'::character varying, 'transfer_in'::character varying, 'transfer_out'::character varying, 'adjustment'::character varying, 'return'::character varying, 'damage'::character varying, 'inbound'::character varying, 'outbound'::character varying])::text[]))),
    CONSTRAINT stock_movements_quantity_check CHECK ((quantity > 0)),
    CONSTRAINT stock_movements_unit_cost_check CHECK (((unit_cost IS NULL) OR (unit_cost >= (0)::numeric)))
);


--
-- Name: suppliers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.suppliers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(160) NOT NULL,
    contact_person character varying(120),
    phone character varying(32),
    email character varying(160),
    address text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: test_cases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_cases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(40) NOT NULL,
    title character varying(200) NOT NULL,
    description text,
    category character varying(24) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT test_cases_category_check CHECK (((category)::text = ANY ((ARRAY['unit'::character varying, 'integration'::character varying, 'e2e'::character varying, 'uat'::character varying])::text[])))
);


--
-- Name: test_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_runs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    test_case_id uuid NOT NULL,
    deployment_id uuid,
    run_by uuid,
    status character varying(16) NOT NULL,
    duration_ms integer,
    error_log text,
    ran_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT test_runs_duration_ms_check CHECK ((duration_ms >= 0)),
    CONSTRAINT test_runs_status_check CHECK (((status)::text = ANY ((ARRAY['passed'::character varying, 'failed'::character varying, 'skipped'::character varying, 'errored'::character varying])::text[])))
);


--
-- Name: user_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    token_hash text NOT NULL,
    ip_address inet,
    user_agent text,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    username character varying(64) NOT NULL,
    email character varying(160) NOT NULL,
    full_name character varying(160) NOT NULL,
    password_hash text NOT NULL,
    role character varying(24) NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    last_login_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    updated_by uuid,
    deleted_at timestamp with time zone,
    CONSTRAINT users_role_check CHECK (((role)::text = ANY ((ARRAY['admin'::character varying, 'manager'::character varying, 'staff'::character varying, 'viewer'::character varying])::text[])))
);


--
-- Name: web_push_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.web_push_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    endpoint text NOT NULL,
    subscription_json jsonb NOT NULL,
    preferences_json jsonb DEFAULT '{"lowStockAlerts": true, "deliveryDispatches": true, "orderStatusUpdates": true}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: import_batches; Type: TABLE; Schema: workbook_import; Owner: -
--

CREATE TABLE workbook_import.import_batches (
    source_file_sha256 character(64) NOT NULL,
    imported_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    product_count integer NOT NULL,
    order_count integer NOT NULL,
    matched_item_count integer NOT NULL,
    quarantined_item_count integer NOT NULL,
    CONSTRAINT import_batches_matched_item_count_check CHECK ((matched_item_count >= 0)),
    CONSTRAINT import_batches_order_count_check CHECK ((order_count >= 0)),
    CONSTRAINT import_batches_product_count_check CHECK ((product_count >= 0)),
    CONSTRAINT import_batches_quarantined_item_count_check CHECK ((quarantined_item_count >= 0))
);


--
-- Name: normalized_order_items; Type: TABLE; Schema: workbook_import; Owner: -
--

CREATE TABLE workbook_import.normalized_order_items (
    source_file_sha256 character(64) NOT NULL,
    item_id text NOT NULL,
    source_row_number integer NOT NULL,
    order_id text NOT NULL,
    product_id text NOT NULL,
    source_product_name text NOT NULL,
    quantity numeric NOT NULL,
    unit_price numeric NOT NULL,
    item_discount numeric,
    reported_line_total numeric,
    CONSTRAINT normalized_order_items_quantity_check CHECK ((quantity > (0)::numeric)),
    CONSTRAINT normalized_order_items_source_row_number_check CHECK ((source_row_number > 0))
);


--
-- Name: normalized_orders; Type: TABLE; Schema: workbook_import; Owner: -
--

CREATE TABLE workbook_import.normalized_orders (
    source_file_sha256 character(64) NOT NULL,
    order_id text NOT NULL,
    natural_key_hash character(64) NOT NULL,
    source_row_number integer NOT NULL,
    source_order_number text NOT NULL,
    order_date date NOT NULL,
    order_time time without time zone,
    reported_subtotal numeric,
    reported_discount numeric,
    reported_amount numeric,
    source_status text,
    CONSTRAINT normalized_orders_natural_key_hash_check CHECK ((natural_key_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT normalized_orders_source_row_number_check CHECK ((source_row_number > 0))
);


--
-- Name: normalized_products; Type: TABLE; Schema: workbook_import; Owner: -
--

CREATE TABLE workbook_import.normalized_products (
    source_file_sha256 character(64) NOT NULL,
    product_id text NOT NULL,
    sku text NOT NULL,
    product_key text NOT NULL,
    source_row_number integer NOT NULL,
    product_name text NOT NULL,
    unit_price numeric NOT NULL,
    category text,
    unit text,
    stock_on_hand numeric,
    reorder_level numeric,
    CONSTRAINT normalized_products_product_name_check CHECK ((length(TRIM(BOTH FROM product_name)) > 0)),
    CONSTRAINT normalized_products_source_row_number_check CHECK ((source_row_number > 0))
);


--
-- Name: quarantined_rows; Type: TABLE; Schema: workbook_import; Owner: -
--

CREATE TABLE workbook_import.quarantined_rows (
    source_file_sha256 character(64) NOT NULL,
    sheet_name text NOT NULL,
    source_row_number integer NOT NULL,
    reason_code text NOT NULL,
    CONSTRAINT quarantined_rows_reason_code_check CHECK ((reason_code = ANY (ARRAY['order_not_found'::text, 'ambiguous_order'::text, 'product_not_found'::text, 'ambiguous_product'::text]))),
    CONSTRAINT quarantined_rows_source_row_number_check CHECK ((source_row_number > 0))
);


--
-- Name: sheet_rows; Type: TABLE; Schema: workbook_import; Owner: -
--

CREATE TABLE workbook_import.sheet_rows (
    source_file_sha256 character(64) NOT NULL,
    sheet_name text NOT NULL,
    source_row_number integer NOT NULL,
    cells jsonb NOT NULL,
    CONSTRAINT sheet_rows_cells_check CHECK ((jsonb_typeof(cells) = 'array'::text)),
    CONSTRAINT sheet_rows_source_row_number_check CHECK ((source_row_number > 0))
);


--
-- Name: source_files; Type: TABLE; Schema: workbook_import; Owner: -
--

CREATE TABLE workbook_import.source_files (
    source_file_sha256 character(64) NOT NULL,
    source_file_name text NOT NULL,
    media_type text NOT NULL,
    source_size_bytes bigint NOT NULL,
    source_file bytea NOT NULL,
    imported_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT source_files_source_file_sha256_check CHECK ((source_file_sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT source_files_source_size_bytes_check CHECK ((source_size_bytes >= 0))
);


--
-- Name: audit_logs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs ALTER COLUMN id SET DEFAULT nextval('public.audit_logs_id_seq'::regclass);


--
-- Name: delivery_status_history id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_status_history ALTER COLUMN id SET DEFAULT nextval('public.delivery_status_history_id_seq'::regclass);


--
-- Name: inventory_policy_history id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_policy_history ALTER COLUMN id SET DEFAULT nextval('public.inventory_policy_history_id_seq'::regclass);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: mv_low_stock; Type: MATERIALIZED VIEW; Schema: public; Owner: -
--

CREATE MATERIALIZED VIEW public.mv_low_stock AS
 SELECT p.id AS product_id,
    p.sku,
    p.name,
    p.min_stock,
    (COALESCE(sum(bs.quantity), (0)::bigint))::integer AS total_qty
   FROM (public.products p
     LEFT JOIN public.branch_stock bs ON (((bs.product_id)::text = (p.id)::text)))
  WHERE ((p.deleted_at IS NULL) AND (p.is_active = true))
  GROUP BY p.id
 HAVING (COALESCE(sum(bs.quantity), (0)::bigint) <= p.min_stock)
  WITH NO DATA;


--
-- Name: ai_forecasts ai_forecasts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_forecasts
    ADD CONSTRAINT ai_forecasts_pkey PRIMARY KEY (id);


--
-- Name: analytics_snapshots analytics_snapshots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.analytics_snapshots
    ADD CONSTRAINT analytics_snapshots_pkey PRIMARY KEY (id);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: branch_stock branch_stock_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_stock
    ADD CONSTRAINT branch_stock_pkey PRIMARY KEY (branch_id, product_id);


--
-- Name: branches branches_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT branches_code_key UNIQUE (code);


--
-- Name: branches branches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT branches_pkey PRIMARY KEY (id);


--
-- Name: categories categories_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_name_key UNIQUE (name);


--
-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);


--
-- Name: client_feedback client_feedback_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.client_feedback
    ADD CONSTRAINT client_feedback_pkey PRIMARY KEY (id);


--
-- Name: customers customers_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_code_key UNIQUE (code);


--
-- Name: customers customers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);


--
-- Name: deliveries deliveries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT deliveries_pkey PRIMARY KEY (id);


--
-- Name: delivery_routes delivery_routes_delivery_id_sequence_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_routes
    ADD CONSTRAINT delivery_routes_delivery_id_sequence_key UNIQUE (delivery_id, sequence);


--
-- Name: delivery_routes delivery_routes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_routes
    ADD CONSTRAINT delivery_routes_pkey PRIMARY KEY (id);


--
-- Name: delivery_status_history delivery_status_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_status_history
    ADD CONSTRAINT delivery_status_history_pkey PRIMARY KEY (id);


--
-- Name: deployments deployments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deployments
    ADD CONSTRAINT deployments_pkey PRIMARY KEY (id);


--
-- Name: development_phases development_phases_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.development_phases
    ADD CONSTRAINT development_phases_name_key UNIQUE (name);


--
-- Name: development_phases development_phases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.development_phases
    ADD CONSTRAINT development_phases_pkey PRIMARY KEY (id);


--
-- Name: development_phases development_phases_sort_order_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.development_phases
    ADD CONSTRAINT development_phases_sort_order_key UNIQUE (sort_order);


--
-- Name: inventory_classifications inventory_classifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_classifications
    ADD CONSTRAINT inventory_classifications_pkey PRIMARY KEY (id);


--
-- Name: inventory_classifications inventory_classifications_product_id_branch_id_classified_a_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_classifications
    ADD CONSTRAINT inventory_classifications_product_id_branch_id_classified_a_key UNIQUE (product_id, branch_id, classified_at);


--
-- Name: inventory_policy_history inventory_policy_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_policy_history
    ADD CONSTRAINT inventory_policy_history_pkey PRIMARY KEY (id);


--
-- Name: materials materials_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.materials
    ADD CONSTRAINT materials_code_key UNIQUE (code);


--
-- Name: materials materials_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.materials
    ADD CONSTRAINT materials_pkey PRIMARY KEY (id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: order_items order_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_pkey PRIMARY KEY (id);


--
-- Name: orders orders_order_no_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_order_no_key UNIQUE (order_no);


--
-- Name: orders orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);


--
-- Name: product_suppliers product_suppliers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_suppliers
    ADD CONSTRAINT product_suppliers_pkey PRIMARY KEY (product_id, supplier_id);


--
-- Name: products products_sku_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_sku_key UNIQUE (sku);


--
-- Name: public_portal_tokens public_portal_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.public_portal_tokens
    ADD CONSTRAINT public_portal_tokens_pkey PRIMARY KEY (id);


--
-- Name: public_portal_tokens public_portal_tokens_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.public_portal_tokens
    ADD CONSTRAINT public_portal_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: sprint_standups sprint_standups_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sprint_standups
    ADD CONSTRAINT sprint_standups_pkey PRIMARY KEY (id);


--
-- Name: sprint_standups sprint_standups_sprint_id_standup_date_author_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sprint_standups
    ADD CONSTRAINT sprint_standups_sprint_id_standup_date_author_id_key UNIQUE (sprint_id, standup_date, author_id);


--
-- Name: sprint_tasks sprint_tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sprint_tasks
    ADD CONSTRAINT sprint_tasks_pkey PRIMARY KEY (id);


--
-- Name: sprints sprints_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sprints
    ADD CONSTRAINT sprints_name_key UNIQUE (name);


--
-- Name: sprints sprints_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sprints
    ADD CONSTRAINT sprints_pkey PRIMARY KEY (id);


--
-- Name: stock_movements stock_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_pkey PRIMARY KEY (id);


--
-- Name: suppliers suppliers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_pkey PRIMARY KEY (id);


--
-- Name: test_cases test_cases_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_cases
    ADD CONSTRAINT test_cases_code_key UNIQUE (code);


--
-- Name: test_cases test_cases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_cases
    ADD CONSTRAINT test_cases_pkey PRIMARY KEY (id);


--
-- Name: test_runs test_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_runs
    ADD CONSTRAINT test_runs_pkey PRIMARY KEY (id);


--
-- Name: user_sessions user_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_pkey PRIMARY KEY (id);


--
-- Name: user_sessions user_sessions_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_token_hash_key UNIQUE (token_hash);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: users users_username_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_username_key UNIQUE (username);


--
-- Name: web_push_subscriptions web_push_subscriptions_endpoint_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.web_push_subscriptions
    ADD CONSTRAINT web_push_subscriptions_endpoint_key UNIQUE (endpoint);


--
-- Name: web_push_subscriptions web_push_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.web_push_subscriptions
    ADD CONSTRAINT web_push_subscriptions_pkey PRIMARY KEY (id);


--
-- Name: import_batches import_batches_pkey; Type: CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.import_batches
    ADD CONSTRAINT import_batches_pkey PRIMARY KEY (source_file_sha256);


--
-- Name: normalized_order_items normalized_order_items_pkey; Type: CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.normalized_order_items
    ADD CONSTRAINT normalized_order_items_pkey PRIMARY KEY (source_file_sha256, item_id);


--
-- Name: normalized_order_items normalized_order_items_source_file_sha256_source_row_number_key; Type: CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.normalized_order_items
    ADD CONSTRAINT normalized_order_items_source_file_sha256_source_row_number_key UNIQUE (source_file_sha256, source_row_number);


--
-- Name: normalized_orders normalized_orders_pkey; Type: CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.normalized_orders
    ADD CONSTRAINT normalized_orders_pkey PRIMARY KEY (source_file_sha256, order_id);


--
-- Name: normalized_orders normalized_orders_source_file_sha256_natural_key_hash_key; Type: CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.normalized_orders
    ADD CONSTRAINT normalized_orders_source_file_sha256_natural_key_hash_key UNIQUE (source_file_sha256, natural_key_hash);


--
-- Name: normalized_orders normalized_orders_source_file_sha256_source_row_number_key; Type: CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.normalized_orders
    ADD CONSTRAINT normalized_orders_source_file_sha256_source_row_number_key UNIQUE (source_file_sha256, source_row_number);


--
-- Name: normalized_products normalized_products_pkey; Type: CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.normalized_products
    ADD CONSTRAINT normalized_products_pkey PRIMARY KEY (source_file_sha256, product_id);


--
-- Name: normalized_products normalized_products_source_file_sha256_product_key_key; Type: CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.normalized_products
    ADD CONSTRAINT normalized_products_source_file_sha256_product_key_key UNIQUE (source_file_sha256, product_key);


--
-- Name: normalized_products normalized_products_source_file_sha256_sku_key; Type: CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.normalized_products
    ADD CONSTRAINT normalized_products_source_file_sha256_sku_key UNIQUE (source_file_sha256, sku);


--
-- Name: normalized_products normalized_products_source_file_sha256_source_row_number_key; Type: CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.normalized_products
    ADD CONSTRAINT normalized_products_source_file_sha256_source_row_number_key UNIQUE (source_file_sha256, source_row_number);


--
-- Name: quarantined_rows quarantined_rows_pkey; Type: CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.quarantined_rows
    ADD CONSTRAINT quarantined_rows_pkey PRIMARY KEY (source_file_sha256, sheet_name, source_row_number);


--
-- Name: sheet_rows sheet_rows_pkey; Type: CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.sheet_rows
    ADD CONSTRAINT sheet_rows_pkey PRIMARY KEY (source_file_sha256, sheet_name, source_row_number);


--
-- Name: source_files source_files_pkey; Type: CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.source_files
    ADD CONSTRAINT source_files_pkey PRIMARY KEY (source_file_sha256);


--
-- Name: idx_audit_action; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_action ON public.audit_logs USING btree (action, occurred_at DESC);


--
-- Name: idx_audit_actor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_actor ON public.audit_logs USING btree (actor_id, occurred_at DESC);


--
-- Name: idx_audit_entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_entity ON public.audit_logs USING btree (entity_type, entity_id, occurred_at DESC);


--
-- Name: idx_audit_occurred; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_occurred ON public.audit_logs USING btree (occurred_at DESC);


--
-- Name: idx_branch_stock_product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_branch_stock_product ON public.branch_stock USING btree (product_id);


--
-- Name: idx_classifications_class; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_classifications_class ON public.inventory_classifications USING btree (classification);


--
-- Name: idx_classifications_product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_classifications_product ON public.inventory_classifications USING btree (product_id);


--
-- Name: idx_customers_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customers_active ON public.customers USING btree (is_active) WHERE (deleted_at IS NULL);


--
-- Name: idx_customers_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customers_type ON public.customers USING btree (customer_type);


--
-- Name: idx_deliveries_driver; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deliveries_driver ON public.deliveries USING btree (driver_id);


--
-- Name: idx_deliveries_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deliveries_order ON public.deliveries USING btree (order_id);


--
-- Name: idx_deliveries_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deliveries_status ON public.deliveries USING btree (status);


--
-- Name: idx_delivery_hist_delivery; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_hist_delivery ON public.delivery_status_history USING btree (delivery_id, changed_at DESC);


--
-- Name: idx_delivery_routes_delivery; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_routes_delivery ON public.delivery_routes USING btree (delivery_id);


--
-- Name: idx_deployments_commit; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deployments_commit ON public.deployments USING btree (commit_sha);


--
-- Name: idx_deployments_env; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deployments_env ON public.deployments USING btree (environment, started_at DESC);


--
-- Name: idx_deployments_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deployments_status ON public.deployments USING btree (status);


--
-- Name: idx_feedback_sprint; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_feedback_sprint ON public.client_feedback USING btree (sprint_id);


--
-- Name: idx_feedback_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_feedback_status ON public.client_feedback USING btree (status);


--
-- Name: idx_feedback_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_feedback_type ON public.client_feedback USING btree (review_type);


--
-- Name: idx_forecasts_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_forecasts_branch ON public.ai_forecasts USING btree (branch_id, period_start);


--
-- Name: idx_forecasts_product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_forecasts_product ON public.ai_forecasts USING btree (product_id, period_start);


--
-- Name: idx_inventory_policy_history_product_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_policy_history_product_time ON public.inventory_policy_history USING btree (product_id, recorded_at, id);


--
-- Name: idx_materials_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_materials_category ON public.materials USING btree (category_id);


--
-- Name: idx_mv_low_stock_pk; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_mv_low_stock_pk ON public.mv_low_stock USING btree (product_id);


--
-- Name: idx_notifications_user_unread; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notifications_user_unread ON public.notifications USING btree (user_id, created_at DESC) WHERE (read_at IS NULL);


--
-- Name: idx_order_items_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_items_order ON public.order_items USING btree (order_id);


--
-- Name: idx_order_items_product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_items_product ON public.order_items USING btree (product_id);


--
-- Name: idx_orders_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_branch ON public.orders USING btree (branch_id, order_date DESC);


--
-- Name: idx_orders_customer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_customer ON public.orders USING btree (customer_id, order_date DESC);


--
-- Name: idx_orders_ref; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_ref ON public.orders USING btree (order_no);


--
-- Name: idx_orders_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_status ON public.orders USING btree (status);


--
-- Name: idx_portal_tokens_customer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_portal_tokens_customer ON public.public_portal_tokens USING btree (customer_id);


--
-- Name: idx_products_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_active ON public.products USING btree (is_active) WHERE (deleted_at IS NULL);


--
-- Name: idx_products_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_category ON public.products USING btree (category);


--
-- Name: idx_products_material; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_material ON public.products USING btree (material_id);


--
-- Name: idx_sessions_expires; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sessions_expires ON public.user_sessions USING btree (expires_at);


--
-- Name: idx_sessions_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sessions_user ON public.user_sessions USING btree (user_id);


--
-- Name: idx_snapshots_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_snapshots_branch ON public.analytics_snapshots USING btree (branch_id, period_start DESC);


--
-- Name: idx_snapshots_type_period; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_snapshots_type_period ON public.analytics_snapshots USING btree (snapshot_type, period_start DESC);


--
-- Name: idx_sprint_tasks_assignee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sprint_tasks_assignee ON public.sprint_tasks USING btree (assignee_id);


--
-- Name: idx_sprint_tasks_sprint; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sprint_tasks_sprint ON public.sprint_tasks USING btree (sprint_id);


--
-- Name: idx_sprint_tasks_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sprint_tasks_status ON public.sprint_tasks USING btree (status);


--
-- Name: idx_stock_movements_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_movements_branch ON public.stock_movements USING btree (branch_id, occurred_at DESC);


--
-- Name: idx_stock_movements_product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_movements_product ON public.stock_movements USING btree (product_id, occurred_at DESC);


--
-- Name: idx_stock_movements_ref; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_movements_ref ON public.stock_movements USING btree (reference_no);


--
-- Name: idx_stock_movements_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_movements_type ON public.stock_movements USING btree (movement_type);


--
-- Name: idx_test_runs_case; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_test_runs_case ON public.test_runs USING btree (test_case_id, ran_at DESC);


--
-- Name: idx_test_runs_dep; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_test_runs_dep ON public.test_runs USING btree (deployment_id);


--
-- Name: idx_users_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_users_active ON public.users USING btree (is_active) WHERE (deleted_at IS NULL);


--
-- Name: idx_users_role; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_users_role ON public.users USING btree (role) WHERE (deleted_at IS NULL);


--
-- Name: idx_web_push_subscriptions_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_web_push_subscriptions_user ON public.web_push_subscriptions USING btree (user_id);


--
-- Name: uq_inventory_policy_history_simulation_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_inventory_policy_history_simulation_key ON public.inventory_policy_history USING btree (simulation_key) WHERE (simulation_key IS NOT NULL);


--
-- Name: uq_stock_movements_reference_normalized; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_stock_movements_reference_normalized ON public.stock_movements USING btree (upper(btrim((reference_no)::text)));


--
-- Name: normalized_order_items_product_idx; Type: INDEX; Schema: workbook_import; Owner: -
--

CREATE INDEX normalized_order_items_product_idx ON workbook_import.normalized_order_items USING btree (source_file_sha256, product_id);


--
-- Name: normalized_orders_date_idx; Type: INDEX; Schema: workbook_import; Owner: -
--

CREATE INDEX normalized_orders_date_idx ON workbook_import.normalized_orders USING btree (source_file_sha256, order_date);


--
-- Name: branches branches_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER branches_set_updated_at BEFORE UPDATE ON public.branches FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();


--
-- Name: categories categories_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER categories_set_updated_at BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();


--
-- Name: client_feedback client_feedback_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER client_feedback_set_updated_at BEFORE UPDATE ON public.client_feedback FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();


--
-- Name: customers customers_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER customers_set_updated_at BEFORE UPDATE ON public.customers FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();


--
-- Name: deliveries deliveries_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER deliveries_set_updated_at BEFORE UPDATE ON public.deliveries FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();


--
-- Name: materials materials_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER materials_set_updated_at BEFORE UPDATE ON public.materials FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();


--
-- Name: orders orders_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER orders_set_updated_at BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();


--
-- Name: products products_inventory_policy_history; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER products_inventory_policy_history AFTER INSERT OR UPDATE OF stock, threshold ON public.products FOR EACH ROW EXECUTE FUNCTION public.record_inventory_policy_history();


--
-- Name: products products_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER products_set_updated_at BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();


--
-- Name: sprint_tasks sprint_tasks_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sprint_tasks_set_updated_at BEFORE UPDATE ON public.sprint_tasks FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();


--
-- Name: sprints sprints_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sprints_set_updated_at BEFORE UPDATE ON public.sprints FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();


--
-- Name: suppliers suppliers_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER suppliers_set_updated_at BEFORE UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();


--
-- Name: test_cases test_cases_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER test_cases_set_updated_at BEFORE UPDATE ON public.test_cases FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();


--
-- Name: users users_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER users_set_updated_at BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();


--
-- Name: ai_forecasts ai_forecasts_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_forecasts
    ADD CONSTRAINT ai_forecasts_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE CASCADE;


--
-- Name: ai_forecasts ai_forecasts_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_forecasts
    ADD CONSTRAINT ai_forecasts_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: analytics_snapshots analytics_snapshots_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.analytics_snapshots
    ADD CONSTRAINT analytics_snapshots_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE CASCADE;


--
-- Name: audit_logs audit_logs_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: branch_stock branch_stock_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_stock
    ADD CONSTRAINT branch_stock_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE CASCADE;


--
-- Name: branch_stock branch_stock_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_stock
    ADD CONSTRAINT branch_stock_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: client_feedback client_feedback_sprint_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.client_feedback
    ADD CONSTRAINT client_feedback_sprint_id_fkey FOREIGN KEY (sprint_id) REFERENCES public.sprints(id) ON DELETE SET NULL;


--
-- Name: customers customers_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: deliveries deliveries_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT deliveries_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: deliveries deliveries_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT deliveries_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: deliveries deliveries_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT deliveries_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;


--
-- Name: delivery_routes delivery_routes_delivery_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_routes
    ADD CONSTRAINT delivery_routes_delivery_id_fkey FOREIGN KEY (delivery_id) REFERENCES public.deliveries(id) ON DELETE CASCADE;


--
-- Name: delivery_status_history delivery_status_history_changed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_status_history
    ADD CONSTRAINT delivery_status_history_changed_by_fkey FOREIGN KEY (changed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: delivery_status_history delivery_status_history_delivery_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_status_history
    ADD CONSTRAINT delivery_status_history_delivery_id_fkey FOREIGN KEY (delivery_id) REFERENCES public.deliveries(id) ON DELETE CASCADE;


--
-- Name: deployments deployments_deployed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deployments
    ADD CONSTRAINT deployments_deployed_by_fkey FOREIGN KEY (deployed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: deployments deployments_rollback_of_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deployments
    ADD CONSTRAINT deployments_rollback_of_fkey FOREIGN KEY (rollback_of) REFERENCES public.deployments(id) ON DELETE SET NULL;


--
-- Name: inventory_classifications inventory_classifications_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_classifications
    ADD CONSTRAINT inventory_classifications_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE CASCADE;


--
-- Name: inventory_classifications inventory_classifications_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_classifications
    ADD CONSTRAINT inventory_classifications_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: inventory_policy_history inventory_policy_history_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_policy_history
    ADD CONSTRAINT inventory_policy_history_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: materials materials_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.materials
    ADD CONSTRAINT materials_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE RESTRICT;


--
-- Name: notifications notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: order_items order_items_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: order_items order_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: orders orders_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE SET NULL;


--
-- Name: orders orders_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;


--
-- Name: product_suppliers product_suppliers_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_suppliers
    ADD CONSTRAINT product_suppliers_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: product_suppliers product_suppliers_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_suppliers
    ADD CONSTRAINT product_suppliers_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE CASCADE;


--
-- Name: products products_material_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_material_id_fkey FOREIGN KEY (material_id) REFERENCES public.materials(id) ON DELETE SET NULL;


--
-- Name: public_portal_tokens public_portal_tokens_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.public_portal_tokens
    ADD CONSTRAINT public_portal_tokens_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;


--
-- Name: sprint_standups sprint_standups_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sprint_standups
    ADD CONSTRAINT sprint_standups_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: sprint_standups sprint_standups_sprint_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sprint_standups
    ADD CONSTRAINT sprint_standups_sprint_id_fkey FOREIGN KEY (sprint_id) REFERENCES public.sprints(id) ON DELETE CASCADE;


--
-- Name: sprint_tasks sprint_tasks_assignee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sprint_tasks
    ADD CONSTRAINT sprint_tasks_assignee_id_fkey FOREIGN KEY (assignee_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: sprint_tasks sprint_tasks_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sprint_tasks
    ADD CONSTRAINT sprint_tasks_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: sprint_tasks sprint_tasks_phase_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sprint_tasks
    ADD CONSTRAINT sprint_tasks_phase_id_fkey FOREIGN KEY (phase_id) REFERENCES public.development_phases(id) ON DELETE RESTRICT;


--
-- Name: sprint_tasks sprint_tasks_sprint_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sprint_tasks
    ADD CONSTRAINT sprint_tasks_sprint_id_fkey FOREIGN KEY (sprint_id) REFERENCES public.sprints(id) ON DELETE CASCADE;


--
-- Name: stock_movements stock_movements_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE RESTRICT;


--
-- Name: stock_movements stock_movements_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: stock_movements stock_movements_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE SET NULL;


--
-- Name: test_runs test_runs_deployment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_runs
    ADD CONSTRAINT test_runs_deployment_id_fkey FOREIGN KEY (deployment_id) REFERENCES public.deployments(id) ON DELETE SET NULL;


--
-- Name: test_runs test_runs_run_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_runs
    ADD CONSTRAINT test_runs_run_by_fkey FOREIGN KEY (run_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: test_runs test_runs_test_case_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_runs
    ADD CONSTRAINT test_runs_test_case_id_fkey FOREIGN KEY (test_case_id) REFERENCES public.test_cases(id) ON DELETE CASCADE;


--
-- Name: user_sessions user_sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: users users_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: users users_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: web_push_subscriptions web_push_subscriptions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.web_push_subscriptions
    ADD CONSTRAINT web_push_subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: import_batches import_batches_source_file_sha256_fkey; Type: FK CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.import_batches
    ADD CONSTRAINT import_batches_source_file_sha256_fkey FOREIGN KEY (source_file_sha256) REFERENCES workbook_import.source_files(source_file_sha256) ON DELETE CASCADE;


--
-- Name: normalized_order_items normalized_order_items_source_file_sha256_fkey; Type: FK CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.normalized_order_items
    ADD CONSTRAINT normalized_order_items_source_file_sha256_fkey FOREIGN KEY (source_file_sha256) REFERENCES workbook_import.source_files(source_file_sha256) ON DELETE CASCADE;


--
-- Name: normalized_order_items normalized_order_items_source_file_sha256_order_id_fkey; Type: FK CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.normalized_order_items
    ADD CONSTRAINT normalized_order_items_source_file_sha256_order_id_fkey FOREIGN KEY (source_file_sha256, order_id) REFERENCES workbook_import.normalized_orders(source_file_sha256, order_id) ON DELETE CASCADE;


--
-- Name: normalized_order_items normalized_order_items_source_file_sha256_product_id_fkey; Type: FK CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.normalized_order_items
    ADD CONSTRAINT normalized_order_items_source_file_sha256_product_id_fkey FOREIGN KEY (source_file_sha256, product_id) REFERENCES workbook_import.normalized_products(source_file_sha256, product_id) ON DELETE RESTRICT;


--
-- Name: normalized_orders normalized_orders_source_file_sha256_fkey; Type: FK CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.normalized_orders
    ADD CONSTRAINT normalized_orders_source_file_sha256_fkey FOREIGN KEY (source_file_sha256) REFERENCES workbook_import.source_files(source_file_sha256) ON DELETE CASCADE;


--
-- Name: normalized_products normalized_products_source_file_sha256_fkey; Type: FK CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.normalized_products
    ADD CONSTRAINT normalized_products_source_file_sha256_fkey FOREIGN KEY (source_file_sha256) REFERENCES workbook_import.source_files(source_file_sha256) ON DELETE CASCADE;


--
-- Name: quarantined_rows quarantined_rows_source_file_sha256_fkey; Type: FK CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.quarantined_rows
    ADD CONSTRAINT quarantined_rows_source_file_sha256_fkey FOREIGN KEY (source_file_sha256) REFERENCES workbook_import.source_files(source_file_sha256) ON DELETE CASCADE;


--
-- Name: sheet_rows sheet_rows_source_file_sha256_fkey; Type: FK CONSTRAINT; Schema: workbook_import; Owner: -
--

ALTER TABLE ONLY workbook_import.sheet_rows
    ADD CONSTRAINT sheet_rows_source_file_sha256_fkey FOREIGN KEY (source_file_sha256) REFERENCES workbook_import.source_files(source_file_sha256) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict SxhQUcybHtfEGIAhlqhoHb6qN0RaXMJmc4EbKu9aiLqoMwlhsqhL5k5RV6fJVpE
