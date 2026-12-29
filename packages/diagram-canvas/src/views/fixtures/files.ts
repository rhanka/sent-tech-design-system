export const files = {
  commande: `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" xmlns:bioc="http://bpmn.io/schema/bpmn/biocolor/1.0" xmlns:color="http://www.omg.org/spec/BPMN/non-normative/color/1.0" id="commande" targetNamespace="urn:synthetic">
<bpmn:collaboration id="collab"><bpmn:participant id="client" name="Client"/><bpmn:participant id="shop" name="Boutique en ligne" processRef="shop_process"/><bpmn:messageFlow id="m1" name="commande" sourceRef="client" targetRef="received"/><bpmn:messageFlow id="m2" name="avis de rupture" sourceRef="notify" targetRef="client"/><bpmn:messageFlow id="m3" name="paiement" sourceRef="client" targetRef="paid"/><bpmn:messageFlow id="m4" name="numéro de suivi" sourceRef="ship" targetRef="client"/></bpmn:collaboration>
<bpmn:process id="shop_process" isExecutable="false">
<bpmn:ioSpecification id="io"><bpmn:dataInput id="cart" name="Panier validé"/><bpmn:dataOutput id="proof" name="Preuve de dépôt"/><bpmn:inputSet id="is"/><bpmn:outputSet id="os"/></bpmn:ioSpecification>
<bpmn:laneSet id="lanes"><bpmn:lane id="sales" name="Service client"><bpmn:flowNodeRef>received</bpmn:flowNodeRef><bpmn:flowNodeRef>check</bpmn:flowNodeRef><bpmn:flowNodeRef>available</bpmn:flowNodeRef><bpmn:flowNodeRef>notify</bpmn:flowNodeRef><bpmn:flowNodeRef>refused</bpmn:flowNodeRef></bpmn:lane><bpmn:lane id="accounts" name="Comptabilité"><bpmn:flowNodeRef>collect</bpmn:flowNodeRef><bpmn:flowNodeRef>paid</bpmn:flowNodeRef><bpmn:flowNodeRef>both</bpmn:flowNodeRef><bpmn:flowNodeRef>invoice</bpmn:flowNodeRef></bpmn:lane><bpmn:lane id="stock" name="Entrepôt"><bpmn:flowNodeRef>prepare</bpmn:flowNodeRef><bpmn:flowNodeRef>join</bpmn:flowNodeRef><bpmn:flowNodeRef>ship</bpmn:flowNodeRef><bpmn:flowNodeRef>delivered</bpmn:flowNodeRef></bpmn:lane></bpmn:laneSet>
<bpmn:startEvent id="received" name="Commande reçue"><bpmn:outgoing>f_received_check</bpmn:outgoing></bpmn:startEvent>
<bpmn:task id="check" name="Vérifier la commande"><bpmn:incoming>f_received_check</bpmn:incoming><bpmn:outgoing>f_check_available</bpmn:outgoing><bpmn:property id="check_p" name="__targetRef_placeholder"/><bpmn:dataInputAssociation id="d1"><bpmn:sourceRef>cart</bpmn:sourceRef><bpmn:targetRef>check_p</bpmn:targetRef></bpmn:dataInputAssociation><bpmn:dataOutputAssociation id="d2"><bpmn:targetRef>form</bpmn:targetRef></bpmn:dataOutputAssociation></bpmn:task>
<bpmn:exclusiveGateway id="available" name="Stock disponible ?"><bpmn:incoming>f_check_available</bpmn:incoming><bpmn:outgoing>f_available_notify</bpmn:outgoing><bpmn:outgoing>f_available_collect</bpmn:outgoing></bpmn:exclusiveGateway>
<bpmn:task id="notify" name="Prévenir le client"><bpmn:incoming>f_available_notify</bpmn:incoming><bpmn:outgoing>f_notify_refused</bpmn:outgoing></bpmn:task>
<bpmn:endEvent id="refused" name="Commande annulée"><bpmn:incoming>f_notify_refused</bpmn:incoming></bpmn:endEvent>
<bpmn:callActivity id="collect" name="Encaisser le paiement"><bpmn:incoming>f_available_collect</bpmn:incoming><bpmn:outgoing>f_collect_paid</bpmn:outgoing></bpmn:callActivity>
<bpmn:intermediateThrowEvent id="paid" name="Paiement reçu"><bpmn:incoming>f_collect_paid</bpmn:incoming><bpmn:outgoing>f_paid_both</bpmn:outgoing></bpmn:intermediateThrowEvent>
<bpmn:parallelGateway id="both"><bpmn:incoming>f_paid_both</bpmn:incoming><bpmn:outgoing>f_both_invoice</bpmn:outgoing><bpmn:outgoing>f_both_prepare</bpmn:outgoing></bpmn:parallelGateway>
<bpmn:task id="invoice" name="Éditer la facture"><bpmn:incoming>f_both_invoice</bpmn:incoming><bpmn:outgoing>f_invoice_join</bpmn:outgoing></bpmn:task>
<bpmn:subProcess id="prepare" name="Préparer le colis"><bpmn:incoming>f_both_prepare</bpmn:incoming><bpmn:outgoing>f_prepare_join</bpmn:outgoing><bpmn:task id="pick" name="Prélever les articles"><bpmn:outgoing>f_pick_pack</bpmn:outgoing></bpmn:task><bpmn:task id="pack" name="Emballer"><bpmn:incoming>f_pick_pack</bpmn:incoming></bpmn:task><bpmn:sequenceFlow id="f_pick_pack" sourceRef="pick" targetRef="pack"/></bpmn:subProcess>
<bpmn:parallelGateway id="join"><bpmn:incoming>f_invoice_join</bpmn:incoming><bpmn:incoming>f_prepare_join</bpmn:incoming><bpmn:outgoing>f_join_ship</bpmn:outgoing></bpmn:parallelGateway>
<bpmn:task id="ship" name="Expédier le colis"><bpmn:incoming>f_join_ship</bpmn:incoming><bpmn:outgoing>f_ship_delivered</bpmn:outgoing><bpmn:dataOutputAssociation id="d3"><bpmn:targetRef>proof</bpmn:targetRef></bpmn:dataOutputAssociation></bpmn:task>
<bpmn:endEvent id="delivered" name="Commande livrée"><bpmn:incoming>f_ship_delivered</bpmn:incoming></bpmn:endEvent>
<bpmn:dataObjectReference id="form" name="Bon de commande" dataObjectRef="form_o"/><bpmn:dataObject id="form_o"/>
<bpmn:sequenceFlow id="f_received_check" sourceRef="received" targetRef="check"/>
<bpmn:sequenceFlow id="f_check_available" sourceRef="check" targetRef="available"/>
<bpmn:sequenceFlow id="f_available_notify" name="non" sourceRef="available" targetRef="notify"/>
<bpmn:sequenceFlow id="f_notify_refused" sourceRef="notify" targetRef="refused"/>
<bpmn:sequenceFlow id="f_available_collect" name="oui" sourceRef="available" targetRef="collect"/>
<bpmn:sequenceFlow id="f_collect_paid" sourceRef="collect" targetRef="paid"/>
<bpmn:sequenceFlow id="f_paid_both" sourceRef="paid" targetRef="both"/>
<bpmn:sequenceFlow id="f_both_invoice" sourceRef="both" targetRef="invoice"/>
<bpmn:sequenceFlow id="f_both_prepare" sourceRef="both" targetRef="prepare"/>
<bpmn:sequenceFlow id="f_invoice_join" sourceRef="invoice" targetRef="join"/>
<bpmn:sequenceFlow id="f_prepare_join" sourceRef="prepare" targetRef="join"/>
<bpmn:sequenceFlow id="f_join_ship" sourceRef="join" targetRef="ship"/>
<bpmn:sequenceFlow id="f_ship_delivered" sourceRef="ship" targetRef="delivered"/>
<bpmn:textAnnotation id="rules"><bpmn:text>[Reference] Règles d’encaissement</bpmn:text></bpmn:textAnnotation><bpmn:textAnnotation id="app1"><bpmn:text>[Component] Stocks</bpmn:text></bpmn:textAnnotation><bpmn:textAnnotation id="app2"><bpmn:text>[Component] Étiquettes</bpmn:text></bpmn:textAnnotation><bpmn:textAnnotation id="app3"><bpmn:text>[Component] Facturation</bpmn:text></bpmn:textAnnotation>
<bpmn:association id="a1" sourceRef="collect" targetRef="rules"/><bpmn:association id="a2" sourceRef="prepare" targetRef="app1"/><bpmn:association id="a3" sourceRef="prepare" targetRef="app2"/><bpmn:association id="a4" sourceRef="invoice" targetRef="app3"/>
</bpmn:process>

<bpmndi:BPMNDiagram id="diagram"><bpmndi:BPMNPlane id="plane" bpmnElement="collab">
<bpmndi:BPMNShape id="client_di" bpmnElement="client" isHorizontal="true"><dc:Bounds x="160" y="40" width="1570" height="60"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="shop_di" bpmnElement="shop" isHorizontal="true"><dc:Bounds x="160" y="170" width="1570" height="670"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="sales_di" bpmnElement="sales" isHorizontal="true"><dc:Bounds x="190" y="170" width="1540" height="250"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="accounts_di" bpmnElement="accounts" isHorizontal="true"><dc:Bounds x="190" y="420" width="1540" height="180"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="stock_di" bpmnElement="stock" isHorizontal="true"><dc:Bounds x="190" y="600" width="1540" height="240"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="received_di" bpmnElement="received"><dc:Bounds x="265" y="215" width="50" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="check_di" bpmnElement="check"><dc:Bounds x="370" y="200" width="120" height="80"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="available_di" bpmnElement="available" isMarkerVisible="true"><dc:Bounds x="555" y="215" width="50" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="notify_di" bpmnElement="notify" bioc:stroke="#073763" bioc:fill="#0b5394" color:background-color="#0b5394" color:border-color="#073763"><dc:Bounds x="670" y="200" width="120" height="80"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="refused_di" bpmnElement="refused"><dc:Bounds x="855" y="215" width="50" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="collect_di" bpmnElement="collect"><dc:Bounds x="676" y="474" width="108" height="62"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="paid_di" bpmnElement="paid"><dc:Bounds x="935" y="480" width="50" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="both_di" bpmnElement="both"><dc:Bounds x="1055" y="480" width="50" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="invoice_di" bpmnElement="invoice"><dc:Bounds x="1160" y="465" width="120" height="80"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="prepare_di" bpmnElement="prepare" isExpanded="false"><dc:Bounds x="1160" y="650" width="120" height="80"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="join_di" bpmnElement="join"><dc:Bounds x="1335" y="665" width="50" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="ship_di" bpmnElement="ship"><dc:Bounds x="1430" y="650" width="120" height="80"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="delivered_di" bpmnElement="delivered"><dc:Bounds x="1635" y="665" width="50" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="form_di" bpmnElement="form"><dc:Bounds x="500" y="320" width="40" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="rules_di" bpmnElement="rules"><dc:Bounds x="670" y="319" width="120" height="66"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="app1_di" bpmnElement="app1"><dc:Bounds x="1060" y="775" width="120" height="30"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="app2_di" bpmnElement="app2"><dc:Bounds x="1240" y="775" width="120" height="30"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="app3_di" bpmnElement="app3"><dc:Bounds x="1300" y="425" width="120" height="30"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="cart_di" bpmnElement="cart"><dc:Bounds x="270" y="320" width="40" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="proof_di" bpmnElement="proof"><dc:Bounds x="1470" y="750" width="40" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNEdge id="f_received_check_di" bpmnElement="f_received_check"><di:waypoint x="315" y="240"/><di:waypoint x="370" y="240"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_check_available_di" bpmnElement="f_check_available"><di:waypoint x="490" y="240"/><di:waypoint x="555" y="240"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_available_notify_di" bpmnElement="f_available_notify"><di:waypoint x="605" y="240"/><di:waypoint x="670" y="240"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_notify_refused_di" bpmnElement="f_notify_refused"><di:waypoint x="790" y="240"/><di:waypoint x="855" y="240"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_available_collect_di" bpmnElement="f_available_collect"><di:waypoint x="580" y="265"/><di:waypoint x="580" y="505"/><di:waypoint x="676" y="505"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_collect_paid_di" bpmnElement="f_collect_paid"><di:waypoint x="784" y="505"/><di:waypoint x="935" y="505"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_paid_both_di" bpmnElement="f_paid_both"><di:waypoint x="985" y="505"/><di:waypoint x="1055" y="505"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_both_invoice_di" bpmnElement="f_both_invoice"><di:waypoint x="1105" y="505"/><di:waypoint x="1160" y="505"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_both_prepare_di" bpmnElement="f_both_prepare"><di:waypoint x="1080" y="530"/><di:waypoint x="1080" y="690"/><di:waypoint x="1160" y="690"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_invoice_join_di" bpmnElement="f_invoice_join"><di:waypoint x="1280" y="505"/><di:waypoint x="1360" y="505"/><di:waypoint x="1360" y="665"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_prepare_join_di" bpmnElement="f_prepare_join"><di:waypoint x="1280" y="690"/><di:waypoint x="1335" y="690"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_join_ship_di" bpmnElement="f_join_ship"><di:waypoint x="1385" y="690"/><di:waypoint x="1430" y="690"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_ship_delivered_di" bpmnElement="f_ship_delivered"><di:waypoint x="1550" y="690"/><di:waypoint x="1635" y="690"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="m1_di" bpmnElement="m1"><di:waypoint x="290" y="100"/><di:waypoint x="290" y="215"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="m2_di" bpmnElement="m2"><di:waypoint x="730" y="200"/><di:waypoint x="730" y="100"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="m3_di" bpmnElement="m3"><di:waypoint x="960" y="100"/><di:waypoint x="960" y="480"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="m4_di" bpmnElement="m4"><di:waypoint x="1490" y="650"/><di:waypoint x="1490" y="100"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="d1_di" bpmnElement="d1"><di:waypoint x="310" y="345"/><di:waypoint x="400" y="345"/><di:waypoint x="400" y="280"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="d2_di" bpmnElement="d2"><di:waypoint x="460" y="280"/><di:waypoint x="460" y="345"/><di:waypoint x="500" y="345"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="d3_di" bpmnElement="d3"><di:waypoint x="1490" y="730"/><di:waypoint x="1490" y="750"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="a1_di" bpmnElement="a1"><di:waypoint x="730" y="474"/><di:waypoint x="730" y="385"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="a2_di" bpmnElement="a2"><di:waypoint x="1190" y="730"/><di:waypoint x="1150" y="775"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="a3_di" bpmnElement="a3"><di:waypoint x="1250" y="730"/><di:waypoint x="1270" y="775"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="a4_di" bpmnElement="a4"><di:waypoint x="1280" y="480"/><di:waypoint x="1320" y="455"/></bpmndi:BPMNEdge>
</bpmndi:BPMNPlane></bpmndi:BPMNDiagram></bpmn:definitions>`,
  relance: `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" xmlns:bioc="http://bpmn.io/schema/bpmn/biocolor/1.0" xmlns:color="http://www.omg.org/spec/BPMN/non-normative/color/1.0" id="relance" targetNamespace="urn:synthetic">

<bpmn:process id="dunning" isExecutable="false">


<bpmn:startEvent id="due" name="Facture échue"><bpmn:outgoing>f_due_call</bpmn:outgoing><bpmn:messageEventDefinition id="due_d"/></bpmn:startEvent>
<bpmn:userTask id="call" name="Appeler le client"><bpmn:incoming>f_due_call</bpmn:incoming><bpmn:outgoing>f_call_wait</bpmn:outgoing></bpmn:userTask>
<bpmn:boundaryEvent id="late" name="2 jours" attachedToRef="call" cancelActivity="false"><bpmn:outgoing>f_late_remind</bpmn:outgoing><bpmn:timerEventDefinition id="late_d"/></bpmn:boundaryEvent>
<bpmn:eventBasedGateway id="wait"><bpmn:incoming>f_call_wait</bpmn:incoming><bpmn:outgoing>f_wait_promise</bpmn:outgoing><bpmn:outgoing>f_wait_week</bpmn:outgoing></bpmn:eventBasedGateway>
<bpmn:intermediateCatchEvent id="promise" name="Paiement reçu"><bpmn:incoming>f_wait_promise</bpmn:incoming><bpmn:outgoing>f_promise_merge</bpmn:outgoing><bpmn:messageEventDefinition id="promise_d"/></bpmn:intermediateCatchEvent>
<bpmn:intermediateCatchEvent id="week" name="7 jours"><bpmn:incoming>f_wait_week</bpmn:incoming><bpmn:outgoing>f_week_fee</bpmn:outgoing><bpmn:timerEventDefinition id="week_d"/></bpmn:intermediateCatchEvent>
<bpmn:businessRuleTask id="fee" name="Calculer la pénalité"><bpmn:incoming>f_week_fee</bpmn:incoming><bpmn:outgoing>f_fee_merge</bpmn:outgoing></bpmn:businessRuleTask>
<bpmn:inclusiveGateway id="merge"><bpmn:incoming>f_fee_merge</bpmn:incoming><bpmn:incoming>f_promise_merge</bpmn:incoming><bpmn:outgoing>f_merge_settle</bpmn:outgoing></bpmn:inclusiveGateway>
<bpmn:subProcess id="settle" name="Solder le dossier"><bpmn:incoming>f_merge_settle</bpmn:incoming><bpmn:outgoing>f_settle_closed</bpmn:outgoing><bpmn:serviceTask id="debit" name="Débiter le compte"><bpmn:outgoing>f_debit_post</bpmn:outgoing></bpmn:serviceTask><bpmn:scriptTask id="post" name="Écrire l’opération"><bpmn:incoming>f_debit_post</bpmn:incoming><bpmn:dataOutputAssociation id="d9"><bpmn:targetRef>books</bpmn:targetRef></bpmn:dataOutputAssociation></bpmn:scriptTask><bpmn:sequenceFlow id="f_debit_post" sourceRef="debit" targetRef="post"/></bpmn:subProcess>
<bpmn:endEvent id="closed" name="Dossier clos"><bpmn:incoming>f_settle_closed</bpmn:incoming><bpmn:terminateEventDefinition id="closed_d"/></bpmn:endEvent>
<bpmn:sendTask id="remind" name="Envoyer un rappel"><bpmn:incoming>f_late_remind</bpmn:incoming><bpmn:outgoing>f_remind_sent</bpmn:outgoing></bpmn:sendTask>
<bpmn:endEvent id="sent" name="Rappel envoyé"><bpmn:incoming>f_remind_sent</bpmn:incoming><bpmn:signalEventDefinition id="sent_d"/></bpmn:endEvent>
<bpmn:dataStoreReference id="books" name="Comptes clients"></bpmn:dataStoreReference>
<bpmn:sequenceFlow id="f_due_call" sourceRef="due" targetRef="call"/>
<bpmn:sequenceFlow id="f_call_wait" sourceRef="call" targetRef="wait"/>
<bpmn:sequenceFlow id="f_wait_promise" sourceRef="wait" targetRef="promise"/>
<bpmn:sequenceFlow id="f_wait_week" sourceRef="wait" targetRef="week"/>
<bpmn:sequenceFlow id="f_week_fee" sourceRef="week" targetRef="fee"/>
<bpmn:sequenceFlow id="f_fee_merge" sourceRef="fee" targetRef="merge"/>
<bpmn:sequenceFlow id="f_promise_merge" sourceRef="promise" targetRef="merge"/>
<bpmn:sequenceFlow id="f_merge_settle" sourceRef="merge" targetRef="settle"/>
<bpmn:sequenceFlow id="f_settle_closed" sourceRef="settle" targetRef="closed"/>
<bpmn:sequenceFlow id="f_late_remind" sourceRef="late" targetRef="remind"/>
<bpmn:sequenceFlow id="f_remind_sent" sourceRef="remind" targetRef="sent"/>
<bpmn:group id="zone" categoryValueRef="zone_v"/><bpmn:textAnnotation id="limit"><bpmn:text>Trois rappels au maximum</bpmn:text></bpmn:textAnnotation>
<bpmn:association id="a9" sourceRef="remind" targetRef="limit"/>
</bpmn:process>
<bpmn:category id="zone_c"><bpmn:categoryValue id="zone_v" value="Relance"/></bpmn:category>
<bpmndi:BPMNDiagram id="diagram"><bpmndi:BPMNPlane id="plane" bpmnElement="dunning">
<bpmndi:BPMNShape id="due_di" bpmnElement="due"><dc:Bounds x="75" y="175" width="50" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="call_di" bpmnElement="call"><dc:Bounds x="200" y="160" width="120" height="80"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="late_di" bpmnElement="late"><dc:Bounds x="280" y="220" width="40" height="40"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="wait_di" bpmnElement="wait"><dc:Bounds x="385" y="175" width="50" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="promise_di" bpmnElement="promise"><dc:Bounds x="505" y="85" width="50" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="week_di" bpmnElement="week"><dc:Bounds x="505" y="275" width="50" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="fee_di" bpmnElement="fee"><dc:Bounds x="620" y="260" width="120" height="80"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="merge_di" bpmnElement="merge"><dc:Bounds x="795" y="175" width="50" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="settle_di" bpmnElement="settle" isExpanded="true"><dc:Bounds x="890" y="105" width="360" height="190"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="debit_di" bpmnElement="debit"><dc:Bounds x="920" y="165" width="120" height="80"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="post_di" bpmnElement="post"><dc:Bounds x="1100" y="165" width="120" height="80"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="closed_di" bpmnElement="closed"><dc:Bounds x="1305" y="175" width="50" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="remind_di" bpmnElement="remind"><dc:Bounds x="240" y="380" width="120" height="80"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="sent_di" bpmnElement="sent"><dc:Bounds x="415" y="395" width="50" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="books_di" bpmnElement="books"><dc:Bounds x="1135" y="365" width="50" height="50"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="zone_di" bpmnElement="zone"><dc:Bounds x="205" y="350" width="300" height="140"/></bpmndi:BPMNShape>
<bpmndi:BPMNShape id="limit_di" bpmnElement="limit"><dc:Bounds x="66" y="399" width="112" height="42"/></bpmndi:BPMNShape>
<bpmndi:BPMNEdge id="f_due_call_di" bpmnElement="f_due_call"><di:waypoint x="125" y="200"/><di:waypoint x="200" y="200"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_call_wait_di" bpmnElement="f_call_wait"><di:waypoint x="320" y="200"/><di:waypoint x="385" y="200"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_wait_promise_di" bpmnElement="f_wait_promise"><di:waypoint x="410" y="175"/><di:waypoint x="410" y="110"/><di:waypoint x="505" y="110"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_wait_week_di" bpmnElement="f_wait_week"><di:waypoint x="410" y="225"/><di:waypoint x="410" y="300"/><di:waypoint x="505" y="300"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_week_fee_di" bpmnElement="f_week_fee"><di:waypoint x="555" y="300"/><di:waypoint x="620" y="300"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_fee_merge_di" bpmnElement="f_fee_merge"><di:waypoint x="740" y="300"/><di:waypoint x="820" y="300"/><di:waypoint x="820" y="225"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_promise_merge_di" bpmnElement="f_promise_merge"><di:waypoint x="555" y="110"/><di:waypoint x="820" y="110"/><di:waypoint x="820" y="175"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_merge_settle_di" bpmnElement="f_merge_settle"><di:waypoint x="845" y="200"/><di:waypoint x="890" y="200"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_debit_post_di" bpmnElement="f_debit_post"><di:waypoint x="1040" y="205"/><di:waypoint x="1100" y="205"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_settle_closed_di" bpmnElement="f_settle_closed"><di:waypoint x="1250" y="200"/><di:waypoint x="1305" y="200"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_late_remind_di" bpmnElement="f_late_remind"><di:waypoint x="300" y="260"/><di:waypoint x="300" y="380"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="f_remind_sent_di" bpmnElement="f_remind_sent"><di:waypoint x="360" y="420"/><di:waypoint x="415" y="420"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="d9_di" bpmnElement="d9"><di:waypoint x="1160" y="245"/><di:waypoint x="1160" y="365"/></bpmndi:BPMNEdge>
<bpmndi:BPMNEdge id="a9_di" bpmnElement="a9"><di:waypoint x="240" y="420"/><di:waypoint x="178" y="420"/></bpmndi:BPMNEdge>
</bpmndi:BPMNPlane></bpmndi:BPMNDiagram></bpmn:definitions>`,
} as const;
